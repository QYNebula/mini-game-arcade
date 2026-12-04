import assert from "node:assert/strict";
import { test } from "node:test";
import { botNames, timing } from "../../games/renmin/online/catalog.js";
import { advance, applyChoice, chatExportScope, createMatch, nightPlanOptions, viewFor } from "./match.js";
import { callModel, fallback, plannedChoice, playable } from "./agents.js";
import { flushEvidenceDiagnostics } from "./diagnostics.js";
import { buildSeatFacts, expiredEvidenceRule, morningEvidence } from "./facts.js";
import { agentMemory, auditConversation, auditIntent, bindRoleAgents, decisionRevision, describeAuditState,
  newEvidenceReport, nightPlanRevision, rememberDiscussion, reviewTactics, roleProfiles, roundFacts, sameDayAction, saveProposal } from "./strategy.js";

const make = () => createMatch(botNames, 252741, 0);
const speech = (game, mind, channel, text, more = {}) => {
  const view = viewFor(game, more.seat ?? 7, more.now);
  const incoming = text ? [{ channel, actor: 1, text }] : [];
  return {
    view, memory: mind, purpose: "speech", channel, mustReply: true, replyTo: 1,
    threads: { public: [] }, incoming, intent: auditIntent(view, incoming), round: roundFacts(view, mind), ...more,
  };
};

test("QQ8E2V keeps the evidence handoff valid after its target escapes without exposing the recipient", async (t) => {
  const game = createMatch(botNames, 591706100, 0,
    ["executive", "director", "judge", "political", "chair", "investigator", "worker", "police", "secretary"]);
  advance(game, game.until);
  assert(applyChoice(game, 7, { type: "prelude", kind: "survey", deliver: true }, game.opened));
  advance(game, game.until);
  assert(applyChoice(game, 5, { type: "night", kind: "escape" }, game.opened));
  advance(game, game.until);
  for (const day of [2, 3]) {
    assert(applyChoice(game, 2, { type: "dayAction", kind: "intel", target: 4 }, game.until));
    if (day === 3) assert(applyChoice(game, 1, { type: "prelude", kind: "transfer" }, game.opened));
    advance(game, game.until);
    advance(game, game.until);
  }
  assert.equal(game.players[4].status, "escaped");
  assert.equal(viewFor(game, 1).self.allegiance, "audit");
  assert.equal(viewFor(game, 1).inbox.findLast(({ action }) => action === "transfer").target, 5);
  assert.equal(viewFor(game, 1).inbox.some(({ holder }) => holder === 2), false);
  const evidence = morningEvidence(game, 2);
  const view = viewFor(game, 6);
  const knownFacts = buildSeatFacts(view, { reports: [{ day: 4, channel: "audit", actor: 2, id: 1, evidence }] });
  const context = speech(game, {}, "dm:1:6", "5号已经出逃了，我移交他的证据还能站队吗？",
    { seat: 6, view, round: undefined, knownFacts });
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const { messages } = JSON.parse(options.body);
    const packet = JSON.parse(messages.at(-1).content);
    assert.equal(packet.knownFacts.evidence[0].count, 2);
    assert.deepEqual(packet.knownFacts.identities[1], { seat: 2, role: "director", basis: "teammate" });
    assert.deepEqual(packet.knownFacts.identities[3], { seat: 4, basis: "unknown" });
    assert.equal(packet.threads.audit, undefined);
    return Response.json({ choices: [{ message: { content: '{"report":"transfer"}' } }] });
  });
  const response = await callModel({ DASHSCOPE_API_KEY: "fixture" }, context);
  assert.deepEqual(playable(context, response.choice), { text: expiredEvidenceRule });
  assert.equal(playable(context, { text: "5号已出逃，规则上不存在向纪检移交证据的路径。" }), null);
  assert.equal(playable(context, { text: "2号手上已经有针对5号的两张证据。" }), null);
  assert(playable(context, { text: "5号已经离场，不能用证据拘捕他，但仍可移交这张牌。" }));
});

test("K5U8JR submits the chief's revised plan and awards the second card to its designated officer", () => {
  const game = createMatch(botNames, 3428989595, 0,
    ["investigator", "political", "executive", "worker", "police", "secretary", "director", "chair", "judge"]);
  advance(game, game.until);
  assert(applyChoice(game, 4, { type: "prelude", kind: "survey", deliver: true }, game.opened));
  advance(game, game.until);
  advance(game, game.until);
  const mind = {};
  saveProposal(mind, 2, { kind: "intel", target: 2, targets: [2, 3] }, 10);
  const message = { id: 11, channel: "audit", day: 2, actor: 1, text: "我有1张针对2号的证据，来自群众调查。建议跟踪2号，由我收证。" };
  const context = speech(game, mind, "audit", message.text, { seat: 7 });
  const facts = buildSeatFacts(context.view, { threads: { audit: [message] } });
  assert.deepEqual(facts.openingCorrupt, [{ target: 2, holder: 1, basis: "player_report", source: "群众调查" }]);
  const revised = playable({ ...context, knownFacts: facts }, { proposal: { kind: "follow", target: 2, member: 1 } });
  saveProposal(mind, 2, revised.tactics.proposal, 13, { messageId: 11, channel: "audit", seat: 1 });
  const view = viewFor(game, 7, game.until);
  const formal = { view, purpose: "dayAction", round: roundFacts(view, mind) };
  const action = plannedChoice(formal);
  assert.deepEqual(action, { type: "dayAction", kind: "follow", target: 2, member: 1 });
  assert.equal(mind.proposal.job, 13);
  assert(applyChoice(game, 7, action, game.until));
  advance(game, game.until);
  advance(game, game.until);
  assert.deepEqual(viewFor(game, 1).cards.map(({ target, source }) => [target, source]), [[2, "群众调查"], [2, "跟踪"]]);
});

test("the chair can commit to a free escape at discussion and re-evaluate if followed", () => {
  const game = createMatch(botNames, 19, 0,
    ["chair", "political", "executive", "worker", "police", "secretary", "director", "investigator", "judge"]);
  const view = viewFor(game, 1);
  const plan = playable({ view, channel: "corrupt", purpose: "speech", nightPlanning: nightPlanOptions(game, 1) }, {
    text: "今晚用人脉省下出逃费用。",
    nightPlan: { prelude: { kind: "favor" }, night: { kind: "escape" } },
  });
  assert.deepEqual(plan.nightPlan, { prelude: { kind: "favor" }, night: { kind: "escape" } });
  const memory = { nightPlan: { ...plan.nightPlan, day: 1, revision: nightPlanRevision(view) } };
  advance(game, game.until);
  const prelude = plannedChoice({ view: viewFor(game, 1), purpose: "prelude", memory });
  assert.equal(prelude.kind, "favor");
  assert(applyChoice(game, 1, prelude, game.opened));
  advance(game, game.until);
  const night = viewFor(game, 1);
  assert.equal(night.nightCosts.escape, 0);
  assert.equal(plannedChoice({ view: night, purpose: "night", memory }).kind, "escape");
  assert.equal(plannedChoice({ view: { ...night, followed: 1 }, purpose: "night", memory }), null);
});

test("the chief can change a raid discussed in a DM and still submit a separate team plan", async (t) => {
  const game = make();
  game.day = 5;
  game.until = timing.discussion;
  game.evidence.push({ id: ++game.cardId, target: 3, holder: 1, source: "测试取证", day: 3 });
  const mind = { proposal: { day: 5, kind: "arrest", target: 9, member: 4 } };
  assert(applyChoice(game, 7, { type: "auditSkill", kind: "raid", target: 3 }, 1000));
  const context = speech(game, mind, "dm:1:7", "今天派我拘捕3号。你突袭9号吧。", { tactical: true });
  assert(reviewTactics(context.view, { purpose: "speech", channel: context.channel, priority: 0 }, context.intent));
  assert(!auditConversation(context.view, "dm:3:7"));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const payload = JSON.parse(options.body);
    calls.push({ model: payload.model, packet: JSON.parse(payload.messages[1].content) });
    const content = JSON.stringify(calls.length === 1 ?
      { text: "3号已有证据，先把突袭留给9号。", proposal: { kind: "arrest", target: 3, member: 1 },
        registration: { kind: "raid", target: 9 } } :
      { report: "skill" });
    return Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] });
  });
  const env = { DASHSCOPE_API_KEY: "test-key" };
  const result = await callModel(env, context);
  const { tactics } = playable(context, result.choice);
  assert.equal(result.finishReason, "stop");
  assert(applyChoice(game, 7, tactics.registration, 2000));
  mind.proposal = { ...tactics.proposal, day: 5 };
  const group = speech(game, mind, "audit", "7号，现在突袭谁？");
  const dm = speech(game, mind, "dm:1:7", "还是突袭9号吗？");
  assert.notEqual(decisionRevision(context), decisionRevision(group));
  for (const view of [group, dm]) {
    const reply = playable(view, (await callModel(env, view)).choice);
    assert.equal(reply.text, "我已登记突袭9号，入夜前还可以改。");
  }
  assert.deepEqual(calls.map(({ model }) => model), Array(3).fill("qwen3.7-plus"));
  assert.deepEqual(calls[1].packet.round, calls[2].packet.round);
  assert.equal(calls[1].packet.voice, calls[0].packet.voice);
  assert(!JSON.stringify(calls[1].packet).includes("你突袭9号吧。"));
  assert.equal(game.players[8].status, "active");
  const formal = { ...group, purpose: "dayAction" };
  const submitted = playable(formal, fallback(formal));
  assert.deepEqual(submitted, { type: "dayAction", kind: "arrest", target: 3, member: 1 });
  assert(applyChoice(game, 7, submitted, game.until));
  assert.equal(game.phase, "detention");
  assert(advance(game, game.until));
  assert.equal(game.players[2].status, "arrested");
  assert.equal(game.players[8].status, "arrested");
  const outcomes = roundFacts(viewFor(game, 7), mind).outcomes;
  assert.deepEqual(outcomes.map(({ kind, target, status }) => [kind, target, status]),
    [["arrest", 3, "executed"], ["raid", 9, "executed"]]);
  assert.equal(roundFacts(viewFor(game, 7), mind).proposal, null);
});

const replay = () => createMatch(botNames, 42, 0, ["secretary", "executive", "worker", "chair",
  "director", "judge", "political", "police", "investigator"]);
const canUpdate = (context) => reviewTactics(context.view,
  { purpose: "speech", channel: context.channel, priority: 0 }, context.intent);

test("opening day keeps regular actions closed and each role controls its own skill", () => {
  const game = replay();
  assert(applyChoice(game, 9, { type: "auditSkill", kind: "hold" }, 500));
  const first = speech(game, {}, "audit", "", { seat: 5 });
  assert.equal(first.round.decisionMaker, null);
  assert.match(describeAuditState(first), /今天没有纪检常规行动/);
  for (const text of ["今天由我拍板，建议先用情报查一个座位。", "今晚我保留技能，配合沙书记建议对高育良进行跟踪。"]) {
    let rejection;
    assert.equal(playable(first, { text }, (reason) => { rejection = reason; return null; }), null);
    assert.equal(rejection, "opening_regular_action");
  }
  const tomorrow = "别把站队和持牌混在一起。明天如果有明确线索，再对7号进行跟踪。";
  assert.equal(playable(first, { text: tomorrow }).text, tomorrow);
  const hold = "今晚不能对任何人进行跟踪。我们先核对手上的线索。";
  assert.equal(playable(first, { text: hold }).text, hold);
  const question = speech(game, {}, "audit", "5号你无权干涉9号发不发动技能", { seat: 5 });
  assert.equal(canUpdate(question), false);
  assert.match(describeAuditState(question), /黑客由9号本人登记。黑客本轮登记了跳过/);
  assert.equal(playable(first, { text: "监听未触发，3号昨晚无违法行为。" }), null);
});

test("asking about yesterday's blocked arrest in either chat leaves today's draft alone", () => {
  const game = replay();
  game.day = 2;
  game.directedDay = 2;
  const attempted = { kind: "arrest", target: 8, member: 9 };
  assert(applyChoice(game, 5, { type: "dayAction", ...attempted }, game.until));
  advance(game, game.until);
  advance(game, game.until);
  const mind = { proposal: { day: 3, kind: "follow", target: 7, member: 1 } };
  for (const [channel, text] of [["audit", "5号，昨天没有派9号去拘捕8号吗"],
    ["dm:1:5", "昨天大家讨论好了，拍9号拘捕8号啊，你为什么没有执行？"]]) {
    const context = speech(game, mind, channel, text, { seat: 5 });
    assert.equal(context.intent.type, "outcome");
    assert.equal(canUpdate(context), false);
    assert.match(describeAuditState(context), /第2天提交的行动是派9号拘捕8号。裁判返回未能执行，具体原因未公布/);
    assert.equal(playable({ ...context, tactical: true }, { proposal: attempted, registration: null }), null);
    assert.deepEqual(context.round.proposal, { kind: "follow", target: 7, member: 1 });
  }
});

test("a two-card question is answered without changing the draft, but a clear follow-up works on fallback", () => {
  const game = replay();
  game.day = 12;
  const mind = { proposal: { day: 12, kind: "arrest", target: 7, member: 1 } };
  const question = speech(game, mind, "dm:1:5", "你觉得会不会，7号是政法委书记，我们的证据还不够呢，因为场上被拘捕的目前都是一张证据就拘捕了", { seat: 5 });
  assert.equal(canUpdate(question), false);
  assert.match(describeAuditState(question), /7号是政法委书记，须同一个在岗执行人持两张/);
  assert.match(describeAuditState(question), /目前草案是派1号拘捕7号/);

  game.day = 13;
  const line = "5号，今天你务必派我跟踪7号，我接受证据，这样我手上就有两张针对7的证据，明天就能把他缉拿归案";
  const update = speech(game, mind, "audit", line, { seat: 5, tactical: true });
  assert(canUpdate(update));
  const accepted = { kind: "follow", target: 7, member: 1 };
  assert.deepEqual(playable(update, fallback(update)).tactics, { proposal: accepted, registration: null });
  const alternative = { ...accepted, member: 9 };
  assert.deepEqual(playable(update, { text: "可以让9号攒第二张牌。", proposal: alternative }).tactics.proposal, alternative);
  assert.equal(playable(update, { proposal: { ...accepted, member: 6 } }), null);
  mind.proposal = { day: 13, ...accepted };
  const fromGroup = speech(game, mind, "audit", line, { seat: 5 });
  const fromDm = speech(game, mind, "dm:1:5", "今天打算怎么安排？", { seat: 5 });
  for (const query of [fromGroup, fromDm]) assert.match(describeAuditState(query), /草案.*跟踪7号，?由1号接收证据|跟踪7号，由1号接收证据.*草案/);
  const submit = { ...fromGroup, purpose: "dayAction" };
  assert.deepEqual(playable(submit, fallback(submit)), { type: "dayAction", ...accepted });
});

test("each computer follows its assigned role, with fresh memory in each match", () => {
  const seats = botNames.map((_, index) => ({ kind: index === 0 ? "human" : "computer" }));
  const first = { game: make(), minds: { 1: { reads: {} } } };
  const second = { game: replay() };
  const firstAgents = bindRoleAgents(first.game, seats);
  const secondAgents = bindRoleAgents(second.game, seats);
  assert.equal(firstAgents.investigator, undefined);
  assert.equal(secondAgents.investigator, 9);
  assert.equal(firstAgents.director, 7);
  assert.equal(secondAgents.director, 5);
  assert(Object.keys(secondAgents).every((role) => Object.hasOwn(roleProfiles, role)));
  assert.equal(Object.keys(roleProfiles).length, 9);
  assert.equal(agentMemory(first, 1), first.minds[1]);
  const firstMind = agentMemory(first, firstAgents.director, true);
  firstMind.reads = { 3: { stance: "suspect", day: 1 } };
  assert.equal(first.minds.director, firstMind);
  assert.equal(agentMemory(first, 6), undefined);
  assert.equal(agentMemory(second, secondAgents.director), undefined);
  assert.deepEqual(agentMemory(second, secondAgents.director, true), {});
});

test("new team reasoning reaches the final choice and can override the earlier draft", async (t) => {
  const game = replay();
  game.day = 3;
  const mind = { proposal: { day: 3, kind: "follow", target: 7, member: 1 } };
  const previous = { ...speech(game, mind, "audit", "", { seat: 5 }), purpose: "dayAction" };
  const message = { id: 14, actor: 1, day: 3, channel: "audit", text: "5号，先核实8号有没有违法牌。昨天公布了跟踪，人没跑，说明不了太多。" };
  const context = speech(game, mind, "audit", message.text, { seat: 5, incoming: [message] });
  const reply = playable(context, { text: "对，没出逃不能证明他没牌。先查这个疑点。", note: "没出逃不能证明8号没有违法牌" });
  rememberDiscussion(mind, message, reply.note);
  const formal = { ...previous, threads: { ...previous.threads, audit: [message] } };
  assert.notEqual(decisionRevision(previous), decisionRevision(formal));
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const packet = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.deepEqual(packet.round.proposal, { kind: "follow", target: 7, member: 1 });
    assert.equal(packet.threads.audit[0].text, message.text);
    assert.deepEqual(packet.discussionNotes, [{ id: 14, actor: 1, day: 3, channel: "audit", text: reply.note }]);
    return Response.json({ choices: [{ message: { content: JSON.stringify({ kind: "intel", target: 8, reasonMessage: 14 }) } }] });
  });
  const submitted = playable(formal, (await callModel({ DASHSCOPE_API_KEY: "test-key" }, formal)).choice);
  assert.deepEqual(submitted, { type: "dayAction", kind: "intel", target: 8, reasonMessage: 14 });
  assert(applyChoice(game, 5, submitted, game.until));
  assert(game.public.some((event) => event.kind === "intel" && event.target === 8));
});

test("6DUPFS replay corrects a false withdrawal and records the actual holder of each card", async (t) => {
  const game = createMatch(botNames, 8, 0, ["investigator", "director", "secretary", "political", "chair",
    "judge", "police", "worker", "executive"]);
  assert.equal(viewFor(game, 2).dayActionWindow, "closed");
  advance(game, game.until);
  assert(applyChoice(game, 8, { type: "prelude", kind: "survey", deliver: false }, game.opened));
  advance(game, game.until);
  advance(game, game.until);

  const draft = { kind: "follow", target: 4, member: 1 };
  const mind = { proposal: { day: 2, ...draft } };
  const line = { id: 22, channel: "audit", actor: 1, day: 2, text: "今天能跟踪吧，我还能登记黑客听4号。" };
  const context = speech(game, mind, "audit", line.text, { seat: 2, incoming: [line] });
  assert.equal(context.round.rules.regularToday, true);
  assert.equal(context.round.rules.submitNow, false);
  assert(!applyChoice(game, 2, { type: "dayAction", ...draft }, game.until - 1));
  assert(applyChoice(game, 1, { type: "auditSkill", kind: "listen", target: 4 }, game.opened));

  let correction;
  const reject = (reason, factualReply) => {
    assert.equal(reason, "incorrect_rule");
    correction = factualReply;
    return null;
  };
  assert.equal(playable(context, { text: "白天无法提交常规跟踪，草案无效。", proposal: null,
    withdrawReason: "白天无法提交常规跟踪。" }, reject), null);
  assert.equal(playable(context, { proposal: null, withdrawReason: "等倒计时。",
    ruleClaim: { key: "submitNow", value: false } }, reject), null);
  assert.match(correction, /第2天.*倒计时结束后.*可以同夜生效.*草案仍是跟踪4号，由1号/);
  assert.deepEqual(roundFacts(viewFor(game, 2), mind).proposal, draft);
  assert.equal(playable(context, { proposal: null, withdrawReason: "先等队友手里的新证据。" }).tactics.proposal, null);
  let packets = 0;
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const [system, user] = JSON.parse(options.body).messages;
    const packet = JSON.parse(user.content);
    if (++packets === 1) {
      assert(system.content.includes(correction));
      assert.equal(packet.incoming[0].id, line.id);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ text: "可以一起做，1号的跟踪收证方案先留着。" }) } }] });
    }
    assert.equal(packet.round.rules.submitNow, true);
    assert.deepEqual(packet.actionOptions.kinds, ["intel", "arrest", "follow", "confirm"]);
    assert.deepEqual(packet.actionOptions.targets.follow, [4, 5, 6, 7, 8, 9]);
    assert.deepEqual(packet.actionOptions.members.follow, [1, 2, 3]);
    assert.equal(packet.threads.audit.at(-1).id, 23);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      kind: "follow", target: 7, member: 2, reasonMessage: 23,
    }) } }] });
  });
  const env = { DASHSCOPE_API_KEY: "test-key" };
  const retry = { ...context, correction, retry: true };
  assert.match(playable(retry, (await callModel(env, retry)).choice).text, /可以一起做/);
  const newLead = { ...line, id: 23, text: "改跟踪7号吧，我刚收到一条指向他的线索。由2号收证。" };
  const formal = { ...speech(game, mind, "audit", "", { seat: 2, now: game.until }), purpose: "dayAction",
    threads: { audit: [line, newLead] } };
  assert.deepEqual(playable(formal, { kind: "confirm" }), { type: "dayAction", ...draft });
  assert.deepEqual(playable(formal, fallback(formal)), { type: "dayAction", ...draft });
  const actual = playable(formal, (await callModel(env, formal)).choice);
  assert.deepEqual(actual, { type: "dayAction", kind: "follow", target: 7, member: 2, reasonMessage: 23 });
  assert(applyChoice(game, 2, actual, game.until));
  assert.equal(game.listen.watched, 4);
  assert.equal(game.follow.target, 7);
  assert(applyChoice(game, 8, { type: "prelude", kind: "transfer" }, game.opened));
  advance(game, game.until);
  advance(game, game.until);
  assert.deepEqual(viewFor(game, 1).cards, [{ target: 4, source: "群众调查", day: 1 }]);
  assert.deepEqual(viewFor(game, 2).cards, [{ target: 7, source: "跟踪", day: 2 }]);
  assert.match(newEvidenceReport(game, 1), /1张针对4号的证据，昨晚新收到1张/);
  assert.match(newEvidenceReport(game, 2), /1张针对7号的证据，昨晚新收到1张/);
  assert.equal(newEvidenceReport(game, 3), "");
  assert(!Object.hasOwn(viewFor(game, 3), "evidenceEvents"));

  const writes = [];
  const pending = [];
  const ctx = { waitUntil: (promise) => pending.push(promise) };
  const database = { prepare: () => ({ bind: (...params) => ({ run: () => writes.push(params) }) }) };
  const room = { code: "REPLAY", match: { id: "fixture", game } };
  flushEvidenceDiagnostics(ctx, database, room);
  flushEvidenceDiagnostics(ctx, database, room);
  await Promise.all(pending);
  const audit = writes.map((params) => [params[11], JSON.parse(params[12])]);
  assert.deepEqual(audit.slice(1), [
    ["evidence_awarded", { card: 2, target: 4, holder: 8, source: "群众调查" }],
    ["evidence_transferred", { card: 2, target: 4, holder: 1, source: "群众调查", from: 8 }],
    ["evidence_awarded", { card: 3, target: 7, holder: 2, source: "跟踪" }],
  ]);
  assert.equal(writes[1][3], writes[2][3]);
});

test("new evidence is reported as a gain plus the available count for each target", () => {
  const game = replay();
  game.day = 3;
  game.evidence = [{ target: 4, holder: 5, day: 1, receivedDay: 1 },
    { target: 4, holder: 5, day: 1, receivedDay: 2 }, { target: 7, holder: 5, day: 2, receivedDay: 2 }];
  game.players[6].status = "escaped";
  const text = newEvidenceReport(game, 5);
  assert.match(text, /2张针对4号的证据，昨晚新收到1张/);
  assert.match(text, /1张针对7号的证据，昨晚新收到1张。7号已离场/);
  game.day++;
  assert.equal(newEvidenceReport(game, 5), "");
});

test("the director's dual-intel draft, model options and last outcome agree", async (t) => {
  const game = replay();
  advance(game, game.until);
  advance(game, game.until);
  advance(game, game.until);
  game.players[0].suspendedThrough = game.day;
  const targets = [4, 6];
  const view = viewFor(game, 5, game.until);
  const context = { view, purpose: "dayAction", round: roundFacts(view, {}), threads: { public: [], audit: [] } };
  assert.deepEqual(auditIntent(view, [{ actor: 1, text: "今天建议情报查4号和6号。" }]).action, { kind: "intel", target: 4, targets });
  t.mock.method(globalThis, "fetch", async (_, request) => {
    const packet = JSON.parse(JSON.parse(request.body).messages[1].content);
    assert.equal(packet.actionOptions.intelMaxTargets, 2);
    assert.deepEqual(packet.actionOptions.members, { arrest: [5, 9], follow: [5, 9] });
    return Response.json({ choices: [{ message: { content: '{"kind":"intel","targets":[4,6]}' } }] });
  });
  const result = await callModel({ DASHSCOPE_API_KEY: "test-key" }, context);
  const action = playable(context, result.choice);
  assert.deepEqual(action, { kind: "intel", target: 4, targets, type: "dayAction" });
  assert(sameDayAction(action, { kind: "intel", targets: [6, 4] }));
  assert(!sameDayAction(action, { kind: "intel", targets: [4, 5] }));
  assert(applyChoice(game, 5, action, game.until));
  const receipt = describeAuditState(speech(game, {}, "audit", "此前查6号的结果怎么样？", { seat: 5 }));
  assert.match(receipt, /查4号、6号上一夜结束时是否持有【违法】。已执行/);
  assert.match(receipt, /4 号持有【违法】.*6 号未持有【违法】/);
});

test("an operator gets only the current skill window and the actual price of affordable actions", async (t) => {
  const game = replay();
  const env = { DASHSCOPE_API_KEY: "test-key" };
  const packets = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const [system, user] = JSON.parse(options.body).messages;
    const packet = JSON.parse(user.content);
    if (packet.phase === "prelude") assert.match(system.content, /只返回对应的 JSON 对象.*\{"kind":"hold"\}/);
    packets.push(packet.actionOptions);
    return Response.json({ choices: [{ message: { content: '{"kind":"hold"}' } }] });
  });
  await callModel(env, { purpose: "auditSkill", view: viewFor(game, 9) });
  assert.deepEqual(packets.pop(), { kinds: ["hold", "listen"], targets: botNames.map((_, index) => index + 1) });
  advance(game, game.until);
  await callModel(env, { purpose: "prelude", view: viewFor(game, 3) });
  assert.deepEqual(packets.pop(), { kinds: ["survey", "blockade", "hold"] });
  await callModel(env, { purpose: "prelude", view: viewFor(game, 4) });
  assert.deepEqual(packets.pop(), { kinds: ["favor", "hold"] });
  const prelude = { purpose: "prelude", view: viewFor(game, 4) };
  assert.equal(playable(prelude, { action: "favor" }, (reason, correction) => {
    assert.equal(reason, "invalid_action");
    assert.match(correction, /\{"kind":"favor"\}/);
    assert.doesNotMatch(correction, /\{"kind":"order"\}/);
    return null;
  }), null);
  assert(applyChoice(game, 4, playable(prelude, { kind: "favor" }), game.opened));
  advance(game, game.until);
  game.players[6].money = 400;
  const regular = { purpose: "night", view: viewFor(game, 7) };
  await callModel(env, regular);
  assert.deepEqual(packets.pop(), { kinds: ["frame", "escape", "hold"], targets: [1, 2, 3, 4, 5, 6, 8, 9],
    costs: { frame: 300, escape: 300, hold: 0 } });
  assert.equal(playable(regular, { kind: "remove", target: 1 }), null);
  assert(!applyChoice(game, 7, { type: "night", kind: "remove", target: 1 }, game.opened));
  await callModel(env, { purpose: "night", view: viewFor(game, 4) });
  assert.deepEqual(packets.pop().costs, { frame: 0, remove: 0, escape: 0, hold: 0 });
});

test("team replies do not claim unknown allies or ask the chief to appoint himself", () => {
  const game = make();
  game.day = 8;
  game.evidence.push({ target: 8, holder: 7, source: "跟踪", day: 7 });
  const group = speech(game, {}, "audit", "局长，手里有什么？");
  assert.equal(playable(group, { text: "2和8已确认为友军。" }), null);
  assert.equal(playable(group, { text: "局长需要的话可以派我。" }), null);
  assert.match(fallback(group).text, /我有1张针对8号的证据/);
  assert.doesNotMatch(fallback(group).text, /局长需要/);
  assert.match(playable(group, { text: "我这就提交跟踪6号。" }).text, /目标和执行人还在商量/);
});

test("character names respect visibility and departure does not hide the final role", () => {
  const game = make();
  const audit = viewFor(game, 7);
  assert.equal(audit.seats[0].name, "陆亦可");
  assert.equal(audit.seats[2].name, "玩家3");
  assert.equal(audit.seats[2].role, undefined);
  assert.equal(viewFor(game, 2).seats[6].name, "玩家7");
  assert.equal(viewFor(game, 3).seats[7].name, "高育良");
  assert.equal(chatExportScope(game, 7), null);
  game.players[2].revealed = true;
  assert.equal(viewFor(game, 2).seats[2].name, "祁同伟");
  Object.assign(game.players[7], { status: "arrested", departedAt: 8000 });
  game.winner = { side: "audit" };
  game.phase = "ended";
  assert.deepEqual(viewFor(game, 7).seats[7], {
    id: 8, name: "高育良", role: "political", status: "arrested",
  });
  assert.deepEqual(chatExportScope(game, 8), { team: "corrupt", privateUntil: 8000 });
  assert.deepEqual(chatExportScope(game, 2), { team: "", privateUntil: Number.MAX_SAFE_INTEGER });
  assert.equal(roundFacts(viewFor(make(), 7), { proposal: { day: 5, kind: "intel", target: 3 } }).proposal, null);
});

test("2UP3RB replay keeps a personal skill response fresh when a teammate skips", () => {
  const game = replay();
  game.day = 2;
  const revision = (seat, purpose) => {
    const view = viewFor(game, seat);
    return decisionRevision({ purpose, view, round: roundFacts(view) });
  };
  const dawn = revision(1, "auditSkill");
  const regular = revision(5, "dayAction");
  assert(applyChoice(game, 9, { type: "auditSkill", kind: "hold" }, game.opened));
  assert.equal(revision(1, "auditSkill"), dawn);
  assert.notEqual(revision(5, "dayAction"), regular);

  assert(applyChoice(game, 9, { type: "auditSkill", kind: "listen", target: 4 }, game.opened));
  const activeTeammate = revision(1, "auditSkill");
  assert.notEqual(activeTeammate, dawn);
  game.evidence.push({ id: ++game.cardId, holder: 1, target: 4, source: "群众调查", day: 1 });
  const withEvidence = revision(1, "auditSkill");
  assert.notEqual(withEvidence, activeTeammate);
  assert(applyChoice(game, 1, { type: "auditSkill", kind: "hold" }, game.opened));
  assert.notEqual(revision(1, "auditSkill"), withEvidence);
});

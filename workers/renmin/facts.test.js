import assert from "node:assert/strict";
import { test } from "node:test";
import { botNames } from "../../games/renmin/online/catalog.js";
import { buildSeatFacts, factConflict, morningEvidence } from "./facts.js";
import { createMatch, viewFor } from "./match.js";

const roles = ["investigator", "political", "executive", "worker", "police", "secretary", "director", "chair", "judge"];
const positions2UP3RB = ["executive", "director", "chair", "police", "judge", "investigator", "political", "worker", "secretary"];

function dawn(positions = roles) {
  const game = createMatch(botNames, 384, 0, positions);
  game.day = 2;
  return game;
}

test("2UP3RB treats the morning total and newly received number as a single card", () => {
  const game = dawn(positions2UP3RB);
  game.evidence.push({ id: 2, holder: 9, target: 3, receivedDay: 1, source: "群众调查", day: 1 });
  const posted = {
    id: 1, day: 2, channel: "audit", actor: 9, text: "我有1张针对3号的证据，昨晚新收到1张。",
    evidence: morningEvidence(game, 9),
  };
  assert.deepEqual(posted.evidence, [{ target: 3, total: 1, added: 1, sources: [{ source: "群众调查", count: 1 }] }]);
  const view = viewFor(game, 2);
  const threads = { audit: [posted, { id: 2, day: 2, channel: "audit", actor: 9, text: "我有两张针对3号的证据。" }] };
  const facts = buildSeatFacts(view, { threads, reports: [posted, posted] });
  assert.deepEqual(facts.evidence, [{ basis: "confirmed_report", holder: 9, target: 3, count: 1, added: 1,
    sources: [{ source: "群众调查", count: 1 }], channel: "audit", messageId: 1, day: 2 }]);
  assert.deepEqual(facts.openingCorrupt, [{ target: 3, basis: "confirmed_report", holder: 9, source: "群众调查" }]);
  const context = { view, facts, channel: "audit" };
  assert.match(factConflict(context, "沙书记持双证针对3号，证据链完整。"), /9号已核实持有1张针对3号/);
  assert.match(factConflict(context, "9号手里有两张针对3号的证据。"), /9号已核实持有1张针对3号/);
  assert.equal(factConflict(context, "9号有一张针对3号的证据。"), null);
  assert.equal(factConflict(context, "如果9号有两张针对3号的证据，可以考虑拘捕。"), null);
  assert.equal(factConflict(context, "9号有两张针对3号的证据吗？"), null);
  assert.equal(factConflict(context, "有人说「9号有两张针对3号的证据」。"), null);
  assert.match(factConflict({ ...context, channel: "dm:2:9" }, "9号持有两张针对3号的证据。"), /1张/);
  assert.equal(factConflict({ ...context, channel: "public" }, "9号持有两张针对3号的证据。"), null);
  assert.equal(factConflict({ ...context, channel: "dm:2:4" }, "9号持有两张针对3号的证据。"), null);
});

test("K5U8JR links a voluntarily reported source to its one card, keeping it distinct from independent proof", () => {
  const game = dawn();
  game.evidence.push({ id: 2, holder: 1, target: 2, receivedDay: 1, source: "群众调查", day: 1 });
  const holder = buildSeatFacts(viewFor(game, 1));
  assert.deepEqual(holder.evidence, [{ basis: "own", holder: 1, target: 2, count: 1, sources: [{ source: "群众调查", count: 1 }] }]);
  assert.deepEqual(holder.openingCorrupt, [{ target: 2, basis: "own", holder: 1, source: "群众调查" }]);
  const chief = viewFor(game, 7);
  assert.deepEqual(buildSeatFacts(chief).openingCorrupt, []);
  const report = { id: 18, day: 2, actor: 1, channel: "audit", text: "我有一张2号的证据。" };
  const source = { id: 19, day: 2, actor: 1, channel: "audit", text: "这张是群众调查给我的。" };
  const shared = buildSeatFacts(chief, { threads: { audit: [report, source] } });
  assert.deepEqual(shared.evidence, [{ basis: "player_report", holder: 1, target: 2, count: 1, countExact: true,
    sources: [{ source: "群众调查" }], channel: "audit", messageId: 18, day: 2, sourceMessageId: 19, sourceChannel: "audit" }]);
  assert.deepEqual(shared.openingCorrupt, [{ target: 2, basis: "player_report", holder: 1, source: "群众调查" }]);
  assert.equal(factConflict({ view: chief, facts: shared, channel: "audit" }, "1号持有两张针对2号的证据。"), null);
  const context = { view: chief, knownFacts: shared, channel: "audit" };
  assert.match(factConflict(context, "群众调查仅证实2号当前持【违法】，无法区分是腐败方还是被栽赃的中间人。"), /只抽取仍在场的开局腐败成员/);
  assert.match(factConflict(context, "情报能确认其真实身份与站队。"), /只返回上一夜结束时是否持有/);
  assert.equal(factConflict(context, "情报能确认2号昨夜是否持有【违法】。"), null);
  assert.deepEqual(buildSeatFacts(viewFor(game, 5), {
    threads: { audit: [report, source] }, reports: [{ ...report, evidence: morningEvidence(game, 1) }],
  }).evidence, []);
});

test("a card from following or listening does not establish the target's original allegiance", () => {
  const game = dawn();
  game.evidence.push({ id: 2, holder: 1, target: 2, receivedDay: 1, source: "跟踪", day: 1 },
    { id: 3, holder: 1, target: 2, receivedDay: 1, source: "黑客", day: 1 });
  const self = viewFor(game, 1);
  const facts = buildSeatFacts(self);
  assert.equal(facts.evidence[0].count, 2);
  assert.deepEqual(facts.openingCorrupt, []);
  assert.match(factConflict({ view: self, facts, channel: "audit" }, "我持有一张针对2号的证据。"), /已核实持有2张/);
  assert.equal(factConflict({ view: self, facts, channel: "audit" }, "我昨晚收到一张针对2号的证据。"), null);
  assert.match(factConflict({ view: self, facts, channel: "audit" }, "我持有一张针对3号的证据。"), /没有针对3号/);
});

test("K5U8JR accepts discussion and deception while flagging a claim contradicted by one's own receipt", () => {
  const view = viewFor(dawn(), 5);
  view.nightResults = [{ day: 1, kind: "hold", status: "skipped" }, { day: 2, kind: "frame", target: 3, status: "applied" }];
  const facts = buildSeatFacts(view);
  assert.deepEqual(facts.latestNight, { day: 1, kind: "hold", status: "skipped" });
  const context = { view, facts, channel: "corrupt" };
  assert.match(factConflict(context, "昨晚已处理3号，若他未倒需补刀或栽赃。"), /昨晚的常规行动按跳过结算/);
  assert.equal(factConflict(context, "我昨晚只是想栽赃3号。"), null);
  assert.equal(factConflict(context, "你昨晚已处理3号了吗？"), null);
  assert.equal(factConflict({ ...context, channel: "dm:3:5" }, "昨晚已处理3号。"), null);
  assert.equal(factConflict({ ...context, channel: "public" }, "昨晚已处理3号。"), null);
});

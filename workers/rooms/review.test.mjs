import test from "node:test";
import assert from "node:assert/strict";
import { create, step, map, station } from "../../games/tycoon/rules.mjs";
import { decide } from "../../games/tycoon/bot.mjs";
import { observedStep, initial, batch } from "../../games/tycoon/review.mjs";
import { summarize } from "./review-cli.mjs";
import { validBatch } from "./review-format.js";
import { newSeat, update, view, wake } from "./tycoon-room.js";

test("普通移动和复盘都使用三枚骰子的点数之和", () => {
  const s = create(2, 42);
  const events = [initial(s)];
  const actor = s.prompt.who;
  assert.ok(observedStep(s, "roll", 0, events));
  assert.equal(s.dice.length, 3);
  assert.ok(s.dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6));
  const total = s.dice[0] + s.dice[1] + s.dice[2];
  assert.equal(s.queue[0].steps, total);
  const data = batch(s, crypto.randomUUID(), events);
  assert.ok(validBatch(data));
  assert.equal(summarize(events, data.humans).players[actor].pips, total);
});

test("2 至 4 人同种子逐步对照，日志不改变骰子、卡牌、结算或回合", () => {
  for (const n of [2, 3, 4]) {
    const s = create(n, 201 + n),
      raw = structuredClone(s),
      id = crypto.randomUUID(),
      events = [initial(s)];
    while (s.round <= 180 && s.winner == null) {
      const k = s.prompt ? decide(s) : null;
      assert.ok(step(raw, k, 12345));
      assert.ok(observedStep(s, k, 12345, events));
      assert.equal(s.revision, events.length - 1);
      if (s.revision % 31 === 0) assert.deepEqual(s, raw);
    }
    assert.deepEqual(s, raw);
    for (let i = 0; i < events.length; i += 24) {
      const b = batch(s, id, events.slice(i, i + 24));
      assert.ok(validBatch(b), JSON.stringify(b.events.filter((e) => !validBatch({ ...b, events: [e] }))));
      assert.ok(JSON.stringify(b).length < 32768);
    }
    const report = summarize(events, batch(s, id, []).humans);
    assert.deepEqual(report.gaps, []);
    for (const p of report.players) {
      assert.equal(p.chosenPower + p.cardPower, p.power);
      assert.equal(p.receivedRent, p.white.received + p.grey.received + p.traffic.received);
      assert.ok(p.powerChoices <= p.incomeChoices && p.chosenPower <= p.possiblePower);
    }
    assert.equal(
      report.players.reduce((x, p) => x + p.paidRent - p.receivedRent, 0),
      0,
    );
  }
});

test("只接收限定字段，拒收玩家信息、牌堆、伪造房间与超大批次", () => {
  const s = create(2, 99),
    e = initial(s),
    b = batch(s, crypto.randomUUID(), [e]);
  assert.ok(validBatch(b));
  for (const bad of [
    { ...b, room: "ABCD23" },
    { ...b, id: "secret" },
    { ...b, events: Array(33).fill(e) },
    ...[{ seed: 4 }, { key: "test" }, { decks: {} }, { name: "姓名" }, { seats: [[], []] }].map((extra) => ({
      ...b,
      events: [{ ...e, ...extra }],
    })),
  ])
    assert.ok(!validBatch(bad));
  assert.ok(!JSON.stringify(b).match(/seed|decks|name|token|recovery/));
});
test("免租、实际到账、升级与跨起点收入分别入账，不重复统计", () => {
  const s = create(2, 1),
    p = s.players[0],
    events = [];
  s.prompt = null;
  s.order = [0, 1];
  s.lots[3] = { owner: 1, level: 1, grey: true };
  p.pos = 3;
  p.shield = true;
  s.queue = [{ op: "land", who: 0, id: 3 }];
  events.push(initial(s));
  function go(key = null) {
    assert.ok(observedStep(s, key, 0, events));
  }
  go();
  s.players[1].pos = 3;
  s.queue = [{ op: "land", who: 1, id: 3 }];
  go();
  go("up");
  s.queue = [{ op: "land", who: 0, id: 3 }];
  go();
  go();
  s.queue = [{ op: "income", who: 0, id: 0, bonus: true }];
  go();
  go("power");
  const r = summarize(events, [1, 0]);
  assert.equal(r.players[1].grey.waived, 1);
  assert.equal(r.players[1].grey.received, 464);
  assert.deepEqual(r.players[1].construction.grey[1], {
    level: 2,
    investments: 1,
    spent: 250,
    visits: 1,
    due: 464,
    received: 464,
  });
  assert.equal(r.players[0].fixedIncome, 600);
  assert.equal(r.players[0].homeRewards, 1);
  assert.equal(r.players[0].possiblePower, 30);
  assert.equal(r.players[0].chosenPower, 30);
  assert.deepEqual(r.transfers, []);
  assert.deepEqual(summarize(events.slice(2), [1, 0]).gaps, [[0, 1]]);
});
test("超时自动支付使用实际动作，余额不足只统计实际到账", () => {
  const s = create(2, 9);
  s.players[0].cash = 35;
  s.prompt = { op: "debt", who: 0, id: 1, sum: 100, to: 1, until: 10 };
  const events = [initial(s)];
  assert.ok(observedStep(s, "quit", 11, events));
  const e = events.at(-1);
  assert.equal(e.by, "timer");
  assert.equal(e.key, "auto");
  assert.equal(e.charge[4], 35);
  assert.equal(e.winner, 1);
});
test("联机只记录有效操作，区分代打，玩家快照不含后台记录", () => {
  const me = { id: "me", token: "private" },
    room = { people: [me], seats: [newSeat(me), { kind: "computer" }], phase: "lobby", host: me.id },
    online = () => true,
    events = [];
  update(room, "me", { type: "start" }, online, 1, [], events);
  const m = room.match;
  m.state.order = [0, 1];
  m.state.prompt.who = 0;
  const roll = { type: "play", key: "roll", match: m.id, revision: 0 };
  assert.ok(update(room, "me", { ...roll, key: "invalid" }, online, 2, [], events));
  assert.equal(events.length, 1);
  room.seats[0].delegated = true;
  m.aiAt = 2;
  wake(room, online, 3, [], events);
  assert.equal(events[1].by, "delegate");
  assert.equal(events[1].op, "roll");
  assert.ok(update(room, "me", roll, online, 4, [], events));
  assert.equal(events.length, m.state.revision + 1);
  assert.ok(!("events" in view(room, "me", online).match));
});

test("新版可上传全部 53 处资产，旧地图缓存的日志不能再补传", () => {
  const s = create(2, 12);
  const id = crypto.randomUUID();
  const prior = { ...batch(s, id, [initial(s)]), edition: 1 };
  assert.ok(!validBatch(prior));
  assert.ok(!validBatch({ ...prior, edition: 2 }));
  for (const t of map) {
    if (t.kind === "lot" || station(t.id)) s.lots[t.id] = { owner: 0, level: 1 };
  }
  const b = batch(s, id, [initial(s)]);
  assert.equal(b.edition, 4);
  assert.equal(b.events[0].lots.length, 53);
  assert.ok(validBatch(b));
  assert.ok(!validBatch({ ...b, edition: 5 }));
});

test("复盘单列多人残局收入与购置支出，兼容旧批次但拒绝新收购", () => {
  const s = create(3, 9);
  s.players[2].out = true;
  s.prompt = { op: "buy", who: 0, id: 7 };
  s.queue = [{ op: "income", who: 0, id: 0, bonus: true }];
  const events = [initial(s)];
  for (const key of ["white", null, "cash"]) assert.ok(observedStep(s, key, 0, events));
  const data = batch(s, crypto.randomUUID(), events);
  assert.ok(validBatch(data));
  const actor = summarize(events, data.humans).players[0];
  assert.equal(actor.fixedIncome, 300);
  assert.equal(actor.cashChosen, 400);
  assert.equal(actor.construction.white[0].spent, 1000);
  assert.equal(actor.construction.grey[0].spent, 0);
  const legacy = { ...data, events: [{ ...events[1], op: "acquire", key: "takeGrey" }] };
  delete legacy.events[0].invest;
  assert.ok(!validBatch(legacy));
  assert.ok(validBatch({ ...legacy, edition: 3 }));
});

import test from "node:test";
import assert from "node:assert/strict";
import { decide } from "../../games/tycoon/bot.mjs";
import { update, upgradeRoom, view, newSeat, deadline, reconcile, wake } from "./tycoon-room.js";

function setup(n = 2) {
  const people = Array.from({ length: n }, (_, id) => ({ id: String(id), token: crypto.randomUUID() }));
  const room = { code: "TTTTTT", phase: "lobby", people, host: "0", seats: people.map(newSeat) };
  const connected = new Set(people.map((p) => p.id));
  const online = (id) => connected.has(id);
  const send = (id, action) =>
    update(room, String(id), { match: room.match?.id, ...action }, online, 1000, []);
  return { room, connected, online, send };
}
test("seating, permissions and hidden data", () => {
  const { room, online, send } = setup();
  assert.ok(send(1, { type: "count", count: 4 }));
  assert.equal(send(0, { type: "count", count: 4 }), null);
  assert.equal(send(1, { type: "seat", seat: 3 }), null);
  assert.ok(send(0, { type: "count", count: 3 }));
  assert.ok(send(0, { type: "start" }));
  for (const seat of [1, 2]) assert.equal(send(0, { type: "bot", seat }), null);
  assert.ok(send(1, { type: "start" }));
  assert.equal(send(0, { type: "start" }), null);
  const r = view(room, "0", online);
  assert.equal(r.match.state.players.length, 4);
  assert.equal(r.match.state.players[2].human, false);
  assert.equal(r.recovery, room.people[0].recovery);
  assert.ok(!JSON.stringify(r).includes(room.people[1].recovery));
  for (const key of ["seed", "queue", "decks"]) assert.ok(!(key in r.match.state));
  assert.ok(!JSON.stringify(r).includes(room.people[0].token));
});
test("旧房间迁移保留产权和座位，已付租的收购或筹款直接结束，过期指令无效", () => {
  for (const prompt of [{ op: "acquire" }, { op: "debt", funding: true }]) {
    const { room, send } = setup();
    send(0, { type: "start" });
    const s = room.match.state;
    room.economy = s.version = 5;
    const match = room.match.id;
    s.order = [0, 1];
    s.players[0].pos = 15;
    s.lots[15] = { owner: 1, grey: true, level: 3 };
    s.prompt = { ...prompt, who: 0, id: 15 };
    upgradeRoom(room);
    upgradeRoom(room);
    assert.equal(s.version, 6);
    assert.equal(s.players[0].pos, 14);
    assert.deepEqual(s.lots[14], { owner: 1, grey: true, level: 3 });
    assert.equal(s.players[0].cash, 3500);
    assert.deepEqual(s.prompt, { op: "roll", who: 1 });
    assert.notEqual(match, room.match.id);
    assert.ok(send(1, { type: "play", key: "roll", revision: s.revision, match }));
    assert.ok(send(1, { type: "play", key: "takeGrey", revision: s.revision }));
  }
});
test("server controls full match, rejects illegal, stale and out of turn actions; restart clears state", () => {
  for (const count of [2, 3, 4]) {
    const { room, send } = setup(count);
    send(0, { type: "start" });
    const s = room.match.state;
    const key = { type: "play", key: "roll", revision: s.revision };
    const who = s.prompt.who;
    assert.ok(send((who + 1) % count, key));
    assert.ok(send(who, { ...key, key: "take" }));
    assert.equal(s.revision, 0);
    assert.equal(send(who, key), null);
    assert.ok(send(who, key));
    for (let i = 0; i < 100 && s.winner === null; i++) {
      const k = decide(s);
      assert.equal(send(s.prompt.who, { type: "play", key: k, revision: s.revision }), null);
      assert.ok(s.log.length <= 80);
    }
    if (s.winner === null) {
      const standing = s.players.filter((p) => !p.out);
      s.lots = {};
      s.prompt = { op: "buy", who: standing[0].id, id: 5 };
      s.queue = standing
        .slice(1)
        .map((p) => ({ op: "charge", who: p.id, to: standing[0].id, sum: p.cash + 1 }));
      assert.equal(send(standing[0].id, { type: "play", key: "skip", revision: s.revision }), null);
      assert.equal(s.winner, standing[0].id);
    }
    assert.equal(room.phase, "finished");
    assert.equal(send(0, { type: "restart" }), null);
    assert.equal(room.match, null);
    assert.equal(room.phase, "lobby");
  }
});
test("offline player pauses, temporary computer moves on alarm and reconnect takes back control", () => {
  const { room, connected, online, send } = setup(3);
  send(0, { type: "start" });
  const s = room.match.state,
    who = String(s.prompt.who);
  connected.delete(who);
  reconcile(room, online, 0);
  assert.notEqual(room.host, who);
  assert.ok(view(room, room.host, online).paused);
  assert.equal(deadline(room, online, 0), 300000);
  wake(room, online, 900000, []);
  assert.equal(s.revision, 0);
  assert.equal(send(room.host, { type: "delegate", seat: Number(who) }), null);
  const due = deadline(room, online, 910000);
  wake(room, online, due, []);
  assert.ok(s.revision > 0);
  connected.add(who);
  reconcile(room, online, due + 1);
  assert.ok(!room.seats[who].delegated);
  connected.clear();
  reconcile(room, online, due + 2);
  assert.equal(deadline(room, online, due + 2), null);
  assert.equal(room.phase, "playing");
});
test("debt deadline works offline and never waits for a client timeout", () => {
  const { room, connected, online, send } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.players[0].cash = 0;
  s.lots[1] = { level: 1, grey: false, owner: 0 };
  s.prompt = { who: 0, op: "debt", sum: 100, to: 1, until: 60000 };
  connected.clear();
  reconcile(room, online, 0);
  assert.equal(deadline(room, online, 0), 60000);
  wake(room, online, 59999, []);
  assert.equal(s.revision, 0);
  wake(room, online, 60000, []);
  assert.equal(s.players[0].cash, 0);
  assert.equal(s.players[1].cash, 3600);
  assert.equal(deadline(room, online, 60000), null);
});
test("room schedules complete playback before a new debt timer and preserves it after a partial sale", () => {
  const { room, send, online } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.players[0].cash = 0;
  s.lots = { 1: { owner: 0, grey: false, level: 3 }, 3: { owner: 1, grey: false, level: 4 } };
  s.prompt = { op: "buy", who: 0, id: 5 };
  s.queue = [{ op: "land", who: 0, id: 3 }];
  s.players[0].pos = 3;
  const effects = [];
  const play = (who, key, now) =>
    update(
      room,
      String(who),
      { type: "play", key, match: room.match.id, revision: s.revision },
      online,
      now,
      effects,
    );
  assert.equal(play(0, "skip", 1000), null);
  assert.equal(effects[0].kind, "rent");
  assert.equal(s.prompt.until, 62500);
  effects.length = 0;
  assert.ok(play(1, "cut:1", 4000));
  assert.ok(play(0, "cut:3", 4000));
  assert.equal(play(0, "cut:1", 4000), null);
  assert.equal(s.prompt.until, 62500);
  assert.equal(s.lots[1].level, 2);
  assert.equal(deadline(room, online, 4100), 62500);
});
test("bot waits until dice, movement and card result finish", () => {
  const { room, send, online } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.prompt = { op: "buy", id: 1, who: 0 };
  s.order = [0, 1];
  s.players[0].pos = 0;
  s.queue = [{ op: "walk", who: 0, steps: 2 }];
  s.decks.good = [10];
  room.seats[1] = { kind: "computer" };
  const effects = [];
  assert.equal(
    update(
      room,
      "0",
      { type: "play", key: "skip", match: room.match.id, revision: s.revision },
      online,
      1000,
      effects,
    ),
    null,
  );
  assert.equal(effects[0].kind, "walk");
  assert.equal(effects[1].card, "年度表彰");
  assert.match(effects[1].result, /15/);
  assert.equal(deadline(room, online, 1000), 1000 + 300 + 2500 + 1500 + 450);
});
test("server keeps manual sales open past solvency and settles once on timeout without acquisition", () => {
  const { room, send, online } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.players[0].cash = 0;
  s.players[0].power = 5;
  s.lots = {
    1: { owner: 1, level: 1, grey: false },
    3: { owner: 0, level: 1, grey: true },
    6: { owner: 0, level: 1 },
    7: { owner: 0, level: 1, grey: false },
  };
  s.prompt = { op: "debt", who: 0, id: 1, sum: 80, to: 1, until: 61000 };
  s.order = [0, 1];
  const play = (key) => send(0, { type: "play", revision: s.revision, key });
  assert.equal(play("sell:3"), null);
  assert.ok(play("sell:6"));
  assert.equal(play("sell:7"), null);
  assert.equal(s.players[1].cash, 3500);
  assert.equal(deadline(room, online, 3000), 61000);
  wake(room, online, 61000, []);
  assert.equal(s.prompt.op, "roll");
  assert.ok(play("takeGrey"));
  assert.equal(s.players[1].cash, 3580);
  assert.equal(s.players[0].cash, 670);
  assert.ok(s.lots[6]);
});
test("room broadcasts one city and affected streets to both seats without exposing draw piles", () => {
  const { room, send, online } = setup();
  send(0, { type: "start" });
  const s = room.match.state,
    effects = [];
  s.prompt = { op: "buy", who: 0, id: 1 };
  s.players[0].pos = 26;
  s.lots = {
    13: { owner: 0, level: 3, grey: true },
    14: { owner: 0, level: 2, grey: false },
    17: { owner: 1, level: 2, grey: true },
  };
  s.queue = [{ op: "land", who: 0, id: 26 }];
  s.decks.fate = [25];
  assert.equal(
    update(
      room,
      "0",
      { type: "play", key: "skip", match: room.match.id, revision: s.revision },
      online,
      1000,
      effects,
    ),
    null,
  );
  for (const seat of ["0", "1"]) {
    const m = view(room, seat, online, effects).match;
    assert.equal(m.effects[0].code, "M26");
    assert.deepEqual(m.effects[0].cityIds, [1]);
    assert.deepEqual(m.effects[0].sites, [13, 14]);
    assert.equal(m.state.lots[17].level, 2);
    assert.ok(!("decks" in m.state));
  }
});

test("机场抵达按服务端站点归属收费，双方同步，不可重复提交或继续出发", () => {
  const { room, online, send } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.order = [0, 1];
  s.players[0].pos = 12;
  s.lots[12] = { owner: 0, level: 1 };
  s.lots[60] = { owner: 1, level: 1 };
  s.prompt = { op: "air", who: 0, id: 12 };
  const action = { type: "play", revision: s.revision, key: "fly:60", cost: 0, source: "good" };
  assert.equal(send(0, action), null);
  assert.ok(send(0, action));
  for (const seat of ["0", "1"]) {
    const v = view(room, seat, online).match.state;
    assert.deepEqual(
      v.players.map((p) => p.cash),
      [3250, 3750],
    );
    assert.equal(v.players[0].pos, 60);
    assert.deepEqual(v.prompt, { op: "roll", who: 1 });
  }
});

test("联机按原牌堆顺序结算新版卡牌，两端收到一致的扣权上限和奖励", () => {
  const { room, online, send } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.players[0].power = 1000;
  s.players[0].cash = 800;
  s.players[0].pos = 26;
  s.players[1].pos = 2;
  s.players[1].cash = 800;
  s.decks.fate = [12];
  s.decks.good = [2];
  s.prompt = { op: "buy", who: 0, id: 1 };
  s.queue = [
    { op: "land", who: 0, id: 26 },
    { op: "land", who: 1, id: 2 },
  ];
  assert.equal(send(0, { type: "play", key: "skip", revision: s.revision }), null);
  for (const seat of ["0", "1"]) {
    const v = view(room, seat, online).match.state;
    assert.equal(v.players[0].power, 920);
    assert.equal(v.players[1].cash, 1000);
    assert.ok(!("decks" in v));
  }
});

test("旧局保留未清偿的租金与变卖时限，付款后跳过收购", () => {
  const { room, send } = setup();
  send(0, { type: "start" });
  const s = room.match.state;
  s.order = [0, 1];
  s.version = room.economy = 5;
  s.players[0].pos = 15;
  s.players[0].cash = 10;
  s.lots[15] = { owner: 1, grey: false, level: 2 };
  s.lots[51] = { owner: 0, grey: true, level: 3 };
  s.prompt = { op: "debt", who: 0, id: 15, sum: 120, to: 1, until: 61000 };
  s.queue = [{ op: "acquire", who: 0, id: 15 }];
  upgradeRoom(room);
  assert.equal(s.prompt.id, 14);
  assert.equal(s.prompt.until, 61000);
  assert.deepEqual(s.queue, []);
  const play = (key) => send(0, { type: "play", key, revision: s.revision });
  assert.equal(play("sell:50"), null);
  assert.equal(play("confirm"), null);
  assert.equal(s.players[1].cash, 3620);
  assert.equal(s.lots[14].owner, 1);
  assert.deepEqual(s.prompt, { op: "roll", who: 1 });
});

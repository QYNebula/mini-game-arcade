import test from "node:test";
import assert from "node:assert/strict";
import { decide } from "../../games/tycoon/bot.mjs";
import { update, view, newSeat, deadline, reconcile, wake } from "./tycoon-room.js";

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
    while (s.winner === null && s.round <= 2000) {
      const k = decide(s);
      assert.equal(send(s.prompt.who, { type: "play", key: k, revision: s.revision }), null);
      assert.ok(s.log.length <= 80);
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
  assert.equal(s.players[0].cash, 50);
  assert.equal(s.players[1].cash, 1600);
  assert.equal(deadline(room, online, 60000), null);
});

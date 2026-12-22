// Long-running games have their own clock and reconnect policy. Board-game
// resignations and the five-minute disconnect grace period do not apply here.
import { duration } from "../../games/tycoon/timing.mjs";
import { initial, observedStep } from "../../games/tycoon/review.mjs";
import { migrateSave } from "../../games/tycoon/migrate.mjs";
import { create, version } from "../../games/tycoon/rules.mjs";
import { decide } from "../../games/tycoon/bot.mjs";

// Split the review at the rules change. Never append new rent data to the old match.
export function upgradeRoom(room) {
  if (room.economy !== 5) return;
  room.economy = version;
  if (!room.match) return;
  migrateSave(room.match.state);
  room.match.reviewStarted = false;
  room.match.id = crypto.randomUUID();
  if (room.match.state.winner != null) room.phase = "finished";
}

const checkpoint = 300000;
const vacantLifetime = 86400000;
const human = (seat) => seat?.kind === "human";
const indexOf = (room, id) => room.seats.findIndex((s) => human(s) && s.id === id);
const computer = (seat) => seat?.kind === "computer" || seat?.delegated;
const disconnected = (room, online) =>
  room.seats.some((s, i) => human(s) && !s.delegated && !online(s.id) && !room.match.state.players[i].out);
export const ready = (room, online) =>
  room.phase === "lobby" && room.seats.every((s) => s && (!human(s) || online(s.id)));
const paused = (r, online) =>
  r.phase === "playing" && (r.hold || !r.people.some((p) => online(p.id)) || disconnected(r, online));
export function newSeat(person) {
  person.recovery = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return { kind: "human", id: person.id };
}

// Return only public match data. The seed, decks, pending jobs, and other
// players' credentials stay in the Durable Object.
export function view(room, id, online, effects = []) {
  const { code, phase, host, seats, match, hold } = room;
  const me = room.people.find((p) => p.id === id);
  let snapshot = null;
  if (match) {
    const { seed, decks, queue, fx, ...state } = match.state;
    snapshot = { id: match.id, state, effects };
  }
  return {
    code,
    phase,
    host,
    you: id,
    seat: indexOf(room, id),
    recovery: me.recovery,
    seats: seats.map((s) => (human(s) ? { ...s, online: online(s.id) } : s)),
    ready: ready(room, online),
    clock: Date.now(),
    hold,
    paused: paused(room, online),
    match: snapshot,
  };
}

// Resolve automatic events with the decision that caused them. This keeps a
// roll, movement, card chain and resulting prompt in a single durable write.
function advance(room, key, now, effects, events) {
  const m = room.match,
    s = m.state;
  // Existing rooms can start collecting mid-game. Never infer earlier actions.
  if (events && !m.reviewStarted) events.push(initial(s));
  const selling = s.prompt.op === "debt",
    startRevision = s.revision;
  do {
    if (!observedStep(s, key, now, events, room.seats[s.prompt?.who]?.delegated)) return false;
    if (s.fx) effects.push(s.fx);
    key = null;
  } while (s.winner === null && !s.prompt);
  if (events) m.reviewStarted = true;
  if (s.winner !== null) room.phase = "finished";
  const playback = effects.reduce((total, fx) => total + duration(fx), 0);
  m.playedUntil = now + playback;
  // A partial sale keeps the original deadline. A second debt in a card chain gets its own clock.
  if (s.prompt?.op === "debt" && !(selling && s.revision === startRevision + 1)) s.prompt.until += playback;
  m.aiAt = 0;
  return true;
}
export function update(room, who, a, online, now, effects, events) {
  const host = room.host === who,
    i = a.seat,
    seat = room.seats[i],
    match = room.match;
  const valid = Number.isInteger(i) && i >= 0 && i < room.seats.length;
  if (room.phase === "lobby") {
    if (a.type === "seat" && valid && !seat) {
      const old = indexOf(room, who);
      room.seats[i] = room.seats[old];
      room.seats[old] = null;
    } else if (host && a.type === "count" && [2, 3, 4].includes(a.count)) {
      if (room.seats.slice(a.count).some(human)) return "请先让末尾的玩家换座。";
      room.seats = Array.from({ length: a.count }, (_, i) => room.seats[i] ?? null);
    } else if (host && a.type === "bot" && valid && !human(seat)) {
      room.seats[i] = seat ? null : { kind: "computer" };
    } else if (host && a.type === "remove" && valid && human(seat) && !online(seat.id)) {
      room.people = room.people.filter((p) => p.id !== seat.id);
      room.seats[i] = null;
    } else if (host && a.type === "start" && ready(room, online)) {
      const players = room.seats.flatMap((s, i) => (human(s) ? [i] : []));
      const state = create(room.seats.length, crypto.getRandomValues(new Uint32Array(1))[0], players);
      if (players.length === 1) {
        state.players[players[0]].name = "玩家" + (players[0] + 1);
        state.log[0].text = "出发顺序 · " + state.order.map((i) => state.players[i].name).join(" → ");
      }
      room.match = { id: crypto.randomUUID(), state, aiAt: 0, reviewStarted: !!events };
      events?.push(initial(state));
      room.phase = "playing";
      room.hold = false;
    } else return "请确认房主权限和座位状态。";
    return null;
  }
  if (a.match !== match.id) return "对局已变更，请等待同步。";
  if (room.phase === "finished" && host && a.type === "restart") {
    room.match = null;
    room.phase = "lobby";
    room.hold = false;
    for (const s of room.seats) if (human(s)) delete s.delegated;
    return null;
  }
  if (room.phase !== "playing") return "本局已结束。";
  const s = match.state;
  if (host && a.type === "hold" && typeof a.value === "boolean") room.hold = a.value;
  else if (host && a.type === "delegate" && valid && human(seat) && !online(seat.id) && !s.players[i].out) {
    seat.delegated = true;
  } else if (
    a.type === "play" &&
    !paused(room, online) &&
    s.prompt?.who === indexOf(room, who) &&
    a.revision === s.revision &&
    typeof a.key === "string" &&
    advance(room, a.key, now, effects, events)
  ) {
    return null;
  } else return "当前无法操作，已同步最新进度。";
  return null;
}

export function reconcile(room, online, now) {
  const present = room.people.filter((p) => online(p.id));
  if (!present.length) room.vacantSince ??= now;
  else {
    delete room.vacantSince;
    if (!online(room.host)) room.host = present[0].id;
    for (const seat of room.seats) if (human(seat) && online(seat.id)) delete seat.delegated;
  }
}
export function deadline(room, online, now) {
  if (room.phase !== "playing") return room.vacantSince == null ? null : room.vacantSince + vacantLifetime;
  const m = room.match,
    q = m.state.prompt;
  const times = [];
  if (q.op === "debt") times.push(q.until);
  if (paused(room, online)) m.aiAt = 0;
  else if (computer(room.seats[q.who])) {
    m.aiAt ||= Math.max(now + 800, (m.playedUntil ?? 0) + 450);
    times.push(m.aiAt);
  } else m.aiAt = 0;
  if (room.vacantSince == null) times.push(now + checkpoint);
  return times.length ? Math.min(...times) : null;
}
export function wake(room, online, now, effects, events) {
  if (room.phase !== "playing") return;
  const m = room.match,
    q = m.state.prompt;
  if (q.op === "debt" && q.until <= now) advance(room, "auto", now, effects, events);
  else if (m.aiAt && m.aiAt <= now && !paused(room, online) && computer(room.seats[q.who]))
    advance(room, decide(m.state), now, effects, events);
}

// Observational only. No random draws, full state, names, credentials or free-form logs.
import { step, incomeChoice, toll, assetCost, homeReward, station, stationRate } from "./rules.mjs?v=14";
export const edition = 4;
const holdings = (s) => Object.entries(s.lots).map(([id, a]) => [+id, a.owner, a.level, Number(!!a.grey)]);
function snapshot(s, op, who, by) {
  return {
    rev: s.revision,
    round: s.round,
    op,
    who,
    by,
    winner: s.winner ?? -1,
    seats: s.players.map((p) => [p.cash, p.power, p.pos, p.jail, +p.shield, +p.out]),
  };
}
export function initial(s) {
  return { ...snapshot(s, "start", -1, "system"), order: s.order.slice(), lots: holdings(s) };
}
export function batch(s, id, events) {
  return { id, edition, humans: s.players.map((p) => Number(p.human)), events };
}
function context(s, q, key, now, delegated) {
  const p = s.players[q?.who],
    id = q?.id;
  const timeout = q?.op === "debt" && now >= q.until;
  const by = !s.prompt ? "system" : timeout ? "timer" : delegated ? "delegate" : p.human ? "human" : "bot";
  const e = { op: q?.op ?? "turn", who: q?.who ?? -1, by };
  if (s.prompt) e.key = timeout ? (p.cash >= q.sum ? "confirm" : "auto") : key;
  if (id != null) e.id = id;
  if (q?.source) e.source = q.source;
  if (q?.op === "income" && s.prompt) {
    const { cash, points } = incomeChoice(q);
    e.income = [cash, points, Number(!!q.bonus)];
  }
  if (q?.op === "income" && q.bonus && !s.prompt) e.fixed = homeReward(s);
  if (q?.op === "buy" && (key === "grey" || key === "white"))
    e.invest = [1, Number(key === "grey"), assetCost(id)];
  if (q?.op === "upgrade" && key === "up") {
    const lot = s.lots[id];
    e.invest = [lot.level + 1, Number(lot.grey), assetCost(id, lot.level + 1)];
  }
  if (q?.op === "land" && p.pos === id && s.lots[id] && s.lots[id].owner !== p.id) {
    const a = s.lots[id],
      travel = station(id);
    const base = travel ? stationRate(id) : null;
    const bill = travel ? { base, sum: base, due: p.shield ? 0 : base, pct: 100 } : toll(s, id, p);
    const waived = travel && q.source === "good";
    e.rent = [
      a.owner,
      a.level,
      +!!a.grey,
      bill.base,
      Math.round(bill.pct * 100),
      bill.sum,
      waived ? 0 : bill.due,
      waived ? 2 : bill.frozen ? 3 : p.shield ? 1 : 0,
    ];
  }
  if (q?.op === "charge" || q?.op === "debt") {
    e.charge = [q.to ?? -1, q.sum, p.cash, 0];
    if (q.to != null) e.balance = s.players[q.to].cash;
  }
  return e;
}
export function observedStep(s, key, now, events, delegated = false) {
  const q = s.prompt ?? s.queue[0];
  let prior, e;
  try {
    if (events) {
      prior = holdings(s);
      e = context(s, q, key, now, delegated);
    }
  } catch {
    /* Missing revisions are flagged by the reader. */
  }
  if (!step(s, key, now)) return false;
  if (e)
    try {
      const row = { ...snapshot(s, e.op, e.who, e.by), ...e };
      if (e.op === "roll") row.roll = s.dice.slice();
      if (s.fx?.code) row.card = s.fx.code;
      if (e.charge) {
        row.charge.push(
          e.balance == null ? 0 : s.players[e.charge[0]].cash - e.balance,
          +(s.prompt?.op === "debt"),
        );
        delete row.balance;
      }
      const lots = holdings(s);
      if (JSON.stringify(prior) !== JSON.stringify(lots)) row.lots = lots;
      events.push(row);
    } catch {
      /* Telemetry must never cause an action to be applied twice. */
    }
  return true;
}

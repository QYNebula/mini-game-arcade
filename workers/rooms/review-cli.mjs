// Developer-only reader. No secrets in the web bundle, URL or command-line arguments.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { fromV5 } from "../../games/tycoon/migrate.mjs";
import { map } from "../../games/tycoon/rules.mjs";

export function summarize(events, humans, edition = 4) {
  const street = (id) => map[edition === 3 ? fromV5(id) : id];
  const levels = () =>
    Array.from({ length: 4 }, (_, i) => ({
      level: i + 1,
      investments: 0,
      spent: 0,
      visits: 0,
      due: 0,
      received: 0,
    }));
  const players = humans.map((h, i) => ({
    seat: i + 1,
    human: !!h,
    rolls: 0,
    pips: 0,
    missedTurns: 0,
    delegated: 0,
    homeRewards: 0,
    fixedIncome: 0,
    construction: { white: levels(), grey: levels() },
    incomeChoices: 0,
    powerChoices: 0,
    possiblePower: 0,
    chosenPower: 0,
    cardPower: 0,
    cashChosen: 0,
    cards: 0,
    bought: 0,
    acquired: 0,
    lost: 0,
    paidRent: 0,
    receivedRent: 0,
    white: { visits: 0, waived: 0, due: 0, received: 0 },
    grey: { visits: 0, waived: 0, due: 0, received: 0 },
    traffic: { visits: 0, waived: 0, due: 0, received: 0 },
    liquidations: 0,
    sales: 0,
    maxDeficit: 0,
    firstBehind50: null,
    firstBehind100: null,
  }));
  let previous,
    lots = new Map(),
    gaps = [];
  const changes = [],
    transfers = [],
    rounds = [],
    properties = new Map();
  for (const e of events) {
    const actor = players[e.who];
    const expected = previous ? previous.rev + 1 : 0;
    const contiguous = expected === e.rev;
    if (!contiguous) gaps.push([expected, e.rev - 1]);
    if (e.roll) {
      actor.rolls++;
      actor.pips += e.roll.reduce((sum, face) => sum + face, 0);
    }
    if (e.by === "delegate") actor.delegated++;
    if (e.op === "bail" && e.key === "skip") actor.missedTurns++;
    if (e.card) actor.cards++;
    if (e.fixed) actor.fixedIncome += e.fixed;
    if (e.invest) {
      const [level, grey, spent] = e.invest;
      const row = actor.construction[grey ? "grey" : "white"][level - 1];
      row.investments++;
      row.spent += spent;
    }
    if (e.income) {
      const [cash, power, home] = e.income;
      actor.incomeChoices++;
      actor.possiblePower += power;
      actor.homeRewards += home;
      if (e.key === "power") {
        actor.powerChoices++;
        actor.chosenPower += power;
      } else actor.cashChosen += cash;
    }
    if (e.rent) {
      const [owner, , grey, , , , due, waiver] = e.rent;
      const kind = street(e.id).kind === "lot" ? (grey ? "grey" : "white") : "traffic";
      const record = players[owner][kind];
      if (kind !== "traffic") {
        const row = players[owner].construction[kind][e.rent[1] - 1];
        row.visits++;
        row.due += due;
      }
      record.visits++;
      record.waived += Number(waiver !== 0);
      record.due += due;
      const tile = properties.get(owner + "/" + e.id);
      if (tile) {
        tile.visits++;
        tile.waived += Number(waiver !== 0);
      }
    }
    if (e.charge && e.id != null && !e.charge[3]) {
      const [owner, , , , paid, pending] = e.charge;
      if (e.op === "charge" && pending) actor.liquidations++;
      if (owner >= 0) {
        actor.paidRent += paid;
        players[owner].receivedRent += paid;
        const kind = street(e.id).kind === "lot" ? (lots.get(e.id)?.[3] ? "grey" : "white") : "traffic";
        players[owner][kind].received += paid;
        const lot = lots.get(e.id);
        if (kind !== "traffic" && lot?.[1] === owner)
          players[owner].construction[kind][lot[2] - 1].received += paid;
        const tile = properties.get(owner + "/" + e.id);
        if (tile) tile.received += paid;
      }
    }
    if (e.key?.startsWith("sell:") || e.key?.startsWith("cut:")) actor.sales++;
    if (e.key === "station" || e.key === "white" || e.key === "grey") actor.bought++;
    if (e.offer && e.key?.startsWith("take")) {
      const [seller, base, price] = e.offer;
      players[seller].lost++;
      actor.acquired++;
      transfers.push({
        round: e.round,
        rev: e.rev,
        property: street(e.id).name,
        seller: seller + 1,
        buyer: e.who + 1,
        powerGap: e.seats[e.who][1] - e.seats[seller][1],
        base,
        price,
      });
    }
    if (e.lots) {
      lots = new Map(e.lots.map((v) => [v[0], v]));
      for (const [id, owner] of e.lots) {
        const k = owner + "/" + id;
        if (!properties.has(k))
          properties.set(k, {
            seat: owner + 1,
            id,
            name: street(id).name,
            firstRound: e.round,
            visits: 0,
            waived: 0,
            received: 0,
          });
      }
    }
    const high = Math.max(...e.seats.filter((v) => !v[5]).map((v) => v[1]));
    e.seats.forEach(([cash, power, , , , out], i) => {
      const p = players[i],
        gap = high - power;
      p.cash = cash;
      p.power = power;
      p.out = !!out;
      if (previous && contiguous) {
        const delta = power - previous.seats[i][1];
        if (e.card) p.cardPower += delta;
        if (delta)
          changes.push({
            round: e.round,
            rev: e.rev,
            seat: i + 1,
            delta,
            power,
            reason: e.card ?? (e.income?.[2] ? "home" : e.op),
            id: e.id,
          });
      }
      if (!out) {
        p.maxDeficit = Math.max(p.maxDeficit, gap);
        if (gap >= 50) p.firstBehind50 ??= e.round;
        if (gap >= 100) p.firstBehind100 ??= e.round;
      }
    });
    const row = { round: e.round, seats: e.seats.map(([cash, power, , , , out]) => ({ cash, power, out })) };
    if (rounds.at(-1)?.round === e.round) rounds.pop();
    rounds.push(row);
    previous = e;
  }
  return { gaps, players, changes, transfers, properties: [...properties.values()], rounds };
}
async function main() {
  const token =
    process.env.TYCOON_REVIEW_TOKEN ||
    readFileSync(homedir() + "/.config/mini-game-arcade/tycoon-review", "utf8").trim();
  const base = process.env.TYCOON_DEV === "1" ? "http://127.0.0.1:8787" : "https://rooms.hmarcade.dpdns.org";
  async function get(params) {
    const res = await fetch(base + "/api/tycoon/review?" + new URLSearchParams(params), {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
    });
    if (!res.ok) throw Error("Review HTTP " + res.status);
    return res.json();
  }
  const [id = "", mode = "summary"] = process.argv.slice(2);
  const list = await get(
    id.length === 6 ? { room: id.toUpperCase() } : id.length === 8 ? { local: id.toLowerCase() } : {},
  );
  if (!id)
    return console.table(
      list.map(({ game, room, edition, humans, round, winner, updated }) => ({
        game,
        room,
        edition,
        humans,
        round,
        winner: winner === -1 ? "—" : winner + 1,
        updated: new Date(updated).toISOString(),
      })),
    );
  const matches = list.filter(
    (row) =>
      row.game.toLowerCase().startsWith(id.toLowerCase()) ||
      row.game.slice(2).startsWith(id.toLowerCase()) ||
      row.room === id.toUpperCase(),
  );
  if (matches.length > 1 && id.length !== 6) throw Error("Multiple matches. Use the complete game ID.");
  const game = matches[0]?.game ?? (/^[LR]-[0-9a-f-]{36}$/.test(id) ? id : null);
  if (!game) throw Error("Game not found in recent sessions");
  const rows = new Map();
  let after = -1,
    meta;
  do {
    const page = await get({ game, after });
    meta = page.meta;
    for (const row of page.events) {
      if (row.rev <= meta.revision && (!rows.has(row.rev) || row.op !== "start")) rows.set(row.rev, row);
    }
    after = page.next;
  } while (after != null);
  const events = [...rows.values()].sort((a, b) => a.rev - b.rev);
  const report = summarize(events, JSON.parse(meta.humans), meta.edition);
  if (mode === "raw") console.log(JSON.stringify({ meta, events }));
  else if (mode === "full") console.log(JSON.stringify({ meta, ...report }));
  else console.log(JSON.stringify({ meta, gaps: report.gaps, players: report.players }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

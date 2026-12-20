import { create, step, map, station } from "./rules.mjs";
import { decide } from "./bot.mjs";
const games = Number(process.argv[2] || 100),
  limit = Number(process.argv[3] || 500);
for (const count of process.argv[4] ? [Number(process.argv[4])] : [2, 3, 4]) {
  const rounds = [],
    wins = Array(count).fill(0);
  let rents = 0,
    debt = 0,
    lostSeveral = 0,
    grey = 0,
    buys = 0,
    highWins = 0,
    highSamples = 0,
    takeovers = 0;
  const shots = {},
    exits = {},
    traffic = { rail: { bought: 0, recovered: 0, revenue: 0 }, air: { bought: 0, recovered: 0, revenue: 0 } };
  for (let i = 0; i < games; i++) {
    const s = create(count, i * 7919 + 438, []);
    const receipts = {};
    let leader,
      lastRound = 0;
    while (s.winner === null && s.round <= limit) {
      if (lastRound !== s.round) {
        lastRound = s.round;
        if ([10, 20, 50, 100, 200, 500].includes(lastRound)) {
          const alive = s.players.filter((p) => !p.out).sort((a, b) => b.power - a.power);
          if (lastRound === 20) leader = alive[0].power > alive[1].power ? alive[0].id : null;
          const x = (shots[lastRound] ??= { n: 0, cash: 0, players: 0, lots: 0, maxed: 0 });
          x.n++;
          x.players += alive.length;
          x.cash += alive.reduce((t, p) => t + p.cash, 0);
          for (const [id, a] of Object.entries(s.lots))
            if (!station(+id)) {
              x.lots++;
              if (a.level === 4) x.maxed++;
            }
        }
      }
      const q = s.prompt,
        k = q ? decide(s) : null,
        job = q ?? s.queue[0];
      if (k === "grey" || k === "white") {
        buys++;
        if (k === "grey") grey++;
      }
      if (k === "takeGrey" || k === "takeWhite") takeovers++;
      const rent = !q && job?.rent,
        actor = s.players[job?.who];
      const before = q?.op === "debt" ? Object.keys(s.lots).length : 0,
        wasOut = actor?.out;
      const transit = (rent || q?.op === "debt") && job.id != null && station(job.id);
      const recipient = transit && s.players[job.to];
      const balance = recipient?.cash;
      if (!step(s, k, 0)) throw Error(JSON.stringify(q));
      if (rent) {
        rents++;
        if (s.prompt?.op === "debt") debt++;
      }
      if (before && q.id != null && !q.funding && before - Object.keys(s.lots).length >= 2) lostSeveral++;
      if (actor && !wasOut && actor.out) {
        const reason = job.rent || (job.op === "debt" && job.id != null) ? "rent" : "card";
        exits[reason] = (exits[reason] || 0) + 1;
      }
      if (k === "station") {
        traffic[map[q.id].kind].bought++;
        receipts[q.id] = 0;
      }
      if (recipient && recipient.cash > balance) {
        const x = traffic[map[job.id].kind],
          cost = map[job.id].price;
        const fee = recipient.cash - balance;
        x.revenue += fee;
        receipts[job.id] += fee;
        if (receipts[job.id] >= cost && receipts[job.id] - fee < cost) x.recovered++;
      }
    }
    if (s.winner !== null) {
      wins[s.winner]++;
      if (leader != null) {
        highSamples++;
        if (s.winner === leader) highWins++;
      }
    }
    rounds.push(s.round);
  }
  rounds.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      count,
      games,
      median: rounds[Math.floor(games / 2)],
      p90: rounds[Math.floor(games * 0.9)],
      unfinished: rounds.filter((n) => n > limit).length,
      wins,
      rents,
      debt,
      lostSeveral,
      buys,
      grey,
      highSamples,
      highWins,
      takeovers,
      exits,
      shots,
      traffic,
    }),
  );
}

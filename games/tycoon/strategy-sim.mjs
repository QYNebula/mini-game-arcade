// Run full games. Rotate policies through all seats for each seed so each
// strategy faces the same board starts, bot profiles and turn order.
// Only ordinary purchases are forced. Grants and transfers still follow the cards.
import { create, step, worth } from "./rules.mjs";
import { decide } from "./bot.mjs";
const seeds = Number(process.argv[2] || 100);
const limit = Number(process.argv[3] || 500);
const policies = ["white", "grey", "adaptive"];
const matchups = {
  2: [
    ["white", "grey"],
    ["grey", "adaptive"],
    ["adaptive", "white"],
  ],
  3: [policies],
  4: policies.map((p) => [...policies, p]),
};
for (const n of [2, 3, 4]) {
  const stats = Object.fromEntries(
    policies.map((name) => [
      name,
      {
        starts: 0,
        wins: 0,
        buys: 0,
        grey: 0,
        upgrades: 0,
        debt: 0,
        trailing: 0,
        comebacks: 0,
      },
    ]),
  );
  const rounds = [],
    duels = [];
  let games = 0,
    unfinished = 0;
  for (let i = 0; i < seeds; i++) {
    for (const group of matchups[n]) {
      for (let rotation = 0; rotation < n; rotation++) {
        const s = create(n, i * 7919 + 438, []);
        const seats = group.map((_, j) => group[(j + rotation) % n]);
        for (const policy of seats) stats[policy].starts++;
        games++;
        let last, duelStart;
        while (s.winner == null && s.round <= limit) {
          const q = s.prompt;
          let k = q ? decide(s) : null;
          if (q && s.round === 20 && last === undefined) {
            const active = s.players
              .filter((p) => !p.out)
              .map((p) => [p.id, worth(s, p)])
              .sort((a, b) => a[1] - b[1]);
            last = active[0][1] < active[1][1] ? active[0][0] : null;
            if (last != null) stats[seats[last]].trailing++;
          }
          if (q) {
            const policy = seats[q.who],
              record = stats[policy];
            if (k === "white" || k === "grey") {
              if (policy !== "adaptive") k = policy;
              record.buys++;
              if (k === "grey") record.grey++;
            }
            if (k === "up") record.upgrades++;
            if (q.op === "debt") record.debt++;
          }
          if (!step(s, k, 0)) throw Error(JSON.stringify(q));
          if (n > 2 && !duelStart && s.players.filter((p) => !p.out).length === 2) duelStart = s.round;
        }
        if (s.winner == null) {
          unfinished++;
          continue;
        }
        const winner = stats[seats[s.winner]];
        winner.wins++;
        if (s.winner === last) winner.comebacks++;
        rounds.push(s.round);
        if (duelStart) duels.push(s.round - duelStart);
      }
    }
  }
  function percentile(values, p) {
    return values.sort((a, b) => a - b)[Math.floor(values.length * p)] ?? null;
  }
  console.log(
    JSON.stringify({
      n,
      games,
      limit,
      unfinished,
      medianFinished: percentile(rounds, 0.5),
      p90Finished: percentile(rounds, 0.9),
      medianDuelFinished: percentile(duels, 0.5),
      stats,
    }),
  );
}

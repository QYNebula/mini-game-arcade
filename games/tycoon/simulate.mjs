import { create, step } from "./rules.mjs";
import { decide } from "./bot.mjs";
const games = Number(process.argv[2] || 100);
const limit = Number(process.argv[3] || 2000);
for (const count of [2, 3, 4]) {
  const rounds = [],
    wins = Array(count).fill(0);
  let rents = 0,
    debt = 0,
    lostSeveral = 0,
    grey = 0,
    buys = 0,
    highWins = 0,
    highSamples = 0;
  for (let i = 0; i < games; i++) {
    const s = create(count, i * 7919 + 438, []);
    let leader,
      liquidating = false;
    while (s.winner === null && s.round <= limit) {
      if (s.round === 20 && leader === undefined) {
        const [first, second] = s.players.filter((p) => !p.out).sort((a, b) => b.power - a.power);
        leader = first.power > second.power ? first.id : null;
      }
      const k = s.prompt ? decide(s) : null;
      if (k === "grey" || k === "white") buys++;
      if (k === "grey") grey++;
      const rent = !s.prompt && s.queue[0]?.rent;
      const before = liquidating && Object.keys(s.lots).length;
      if (!step(s, k, 0)) throw Error(JSON.stringify(s.prompt));
      if (liquidating && before - Object.keys(s.lots).length >= 2) lostSeveral++;
      liquidating = rent && s.prompt?.op === "debt";
      if (rent) rents++;
      if (liquidating) debt++;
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
  console.log({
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
    uniquePowerLeaderAtRound20: highSamples,
    leaderWins: highWins,
  });
}

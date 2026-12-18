import { create, step } from "./rules.mjs";
import { decide } from "./bot.mjs";
const games = Number(process.argv[2] || 100);
for (const count of [2, 3, 4]) {
  const rounds = [],
    wins = [0, 0, 0, 0];
  for (let i = 0; i < games; i++) {
    const s = create(count, i * 7919 + 438, []);
    while (s.winner === null && s.round <= 300) {
      if (!step(s, s.prompt ? decide(s) : null, 0)) throw Error(JSON.stringify(s.prompt));
    }
    if (s.winner !== null) wins[s.winner]++;
    rounds.push(s.round);
  }
  rounds.sort((a, b) => a - b);
  console.log({
    count,
    games,
    median: rounds[Math.floor(games / 2)],
    p90: rounds[Math.floor(games * 0.9)],
    unfinished: rounds.filter((n) => n > 300).length,
    wins,
  });
}

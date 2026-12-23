import {
  nextTile,
  station,
  stationDue,
  stationRate,
  crossesHome,
  map,
  choices,
  owned,
  incomeChoice,
  assetCost,
  rent,
  toll,
  multiplier,
} from "./rules.mjs?v=15";

// Ways to roll each sum from 3 to 18 with three six-sided dice.
const ways = [1, 3, 6, 10, 15, 21, 25, 27, 27, 25, 21, 15, 10, 6, 3, 1];
function ahead(s, p, position, shield = p.shield) {
  let risk = 0,
    expansion = 0;
  for (let d = 3; d <= 18; d++) {
    const id = (position + d) % map.length,
      a = s.lots[id];
    const probability = ways[d - 3] / 216;
    if (!a) expansion += map[id].price * probability;
    else if (a.owner === p.id) {
      if (!station(id) && a.level < 4) expansion += assetCost(id, a.level + 1) * probability;
    } else if (!shield) {
      // A shield may be consumed at departure, before the next roll.
      risk += (station(id) ? stationRate(id) : toll(s, id, p).sum) * probability;
    }
  }
  return { risk, expansion };
}

function chooseIncome(s, p, rivals, reserve, expansion) {
  const { cash, points } = incomeChoice(s.prompt);
  const lots = owned(s, p);
  const gap = p.power - Math.max(...rivals.map((x) => x.power));
  // Weight power exposure by actual rent at stake, including rival grey lots.
  let exposure = 0;
  for (const id in s.lots) {
    const lot = s.lots[id];
    if (lot.grey) exposure += rent(id, lot) * (lot.owner === p.id ? rivals.length : 1);
  }
  const target = 2 * reserve + 3 * expansion + Math.max(0, 5 - lots.length) * 325;
  const benefit = points * (18 + Math.min(10, exposure / 150) - Math.max(-8, Math.min(8, gap / 6)));
  return p.cash < reserve || Math.min(Math.max(0, target - p.cash), cash) + cash * 0.55 > benefit
    ? "cash"
    : "power";
}

function chooseIndustry(s, p, rivals) {
  const white = multiplier(false, p.power, 0);
  let margin = 0;
  for (const other of rivals) margin += multiplier(true, p.power, other.power) - white;
  // Stable and industrial players require a bigger premium before locking in more grey land.
  const lots = owned(s, p);
  const concentration = lots.filter((t) => s.lots[t.id].grey).length / Math.max(1, lots.length);
  const threshold = [4, 6, -4, 1][p.id] + 4 * concentration;
  return margin / rivals.length > threshold ? "grey" : "white";
}

export function decide(s) {
  const { who, op, id } = s.prompt,
    p = s.players[who];
  if (op === "roll") return "roll";
  if (op === "debt") return p.cash >= s.prompt.sum ? "confirm" : "auto";
  const options = choices(s).filter((c) => !c.disabled);
  const find = (k) => options.find((c) => c.key === k);
  const { risk, expansion } = ahead(s, p, p.pos);
  const reserve = [500, 650, 350, 450][who] + Math.min(1800, risk * 1.6);
  const affordable = (k, buffer) => find(k)?.cost + buffer <= p.cash;
  const rivals = s.players.filter((x) => x !== p && !x.out);
  switch (op) {
    case "income":
      return chooseIncome(s, p, rivals, reserve, expansion);
    case "buy":
      return p.cash >= map[id].price + reserve ? chooseIndustry(s, p, rivals) : "skip";
    case "upgrade": {
      const lot = s.lots[id];
      const average = rivals.reduce((n, x) => n + multiplier(lot.grey, p.power, x.power), 0) / rivals.length;
      const gain = ((rent(id, { level: lot.level + 1 }) - rent(id, lot)) * average) / 100;
      // Strong marginal returns justify using some of the expansion reserve.
      return affordable("up", reserve * (gain >= assetCost(id, lot.level + 1) ? 0.7 : 1)) ? "up" : "skip";
    }
    case "bail":
      return p.cash > reserve + 500 && owned(s, p).length < 8 ? "pay" : "skip";
    case "station":
      return affordable("station", reserve * 1.35) ? "station" : "skip";
    case "air":
    case "rail": {
      const dest = nextTile(p, op).id;
      const k = op === "rail" ? "train" : "fly:" + dest;
      const ride = find(k);
      if (!ride) return "skip";
      const reward = op === "rail" && crossesHome(p, p.pos, (dest - p.pos + 72) % 72);
      const due = stationDue(s, dest, p);
      const keepShield = p.shield && (!s.lots[dest] || s.lots[dest].owner === p.id);
      if (!reward && due > p.cash) return "skip";
      return reward || risk > ahead(s, p, dest, keepShield).risk + due ? k : "skip";
    }
  }
}

import {
  nextTile,
  station,
  stationDue,
  crossesHome,
  map,
  choices,
  owned,
  incomeChoice,
  assetCost,
  quote,
  toll,
  multiplier,
  proceeds,
} from "./rules.mjs?v=13";

// Estimate useful cash for the coming turns from visible holdings and the
// two-dice distribution. No access to the seed, future rolls or draw piles.
function chooseIncome(s, p, rivals, reserve) {
  const { cash, points } = incomeChoice(s.prompt);
  const lots = owned(s, p);
  const gap = p.power - Math.max(...rivals.map((x) => x.power));
  const grey = lots.filter((t) => s.lots[t.id].grey).length;
  let exposure = 0;
  for (let d = 2; d <= 12; d++) {
    const id = (p.pos + d) % map.length,
      t = map[id],
      a = s.lots[id];
    let cost = 0;
    if (!a) cost = t.price;
    else if (a.owner !== p.id) cost = station(id) ? stationDue(s, id, p) : toll(s, id, p).due;
    else if (t.kind === "lot" && a.level < 4) cost = assetCost(id, a.level + 1);
    exposure += (cost * (6 - Math.abs(7 - d))) / 36;
  }
  // A short portfolio benefits from expansion money. A grey portfolio and
  // a power deficit make the power alternative more valuable.
  const target = reserve * 2 + 3 * exposure + Math.max(0, 5 - lots.length) * 325;
  const valueOfPower = points * (18 + Math.min(3, grey) * 3 - Math.max(-8, Math.min(8, gap / 6)));
  const need = Math.max(0, target - p.cash);
  return p.cash < reserve || Math.min(need, cash) + cash * 0.55 > valueOfPower ? "cash" : "power";
}

export function decide(s) {
  const { who, op, id, funding } = s.prompt,
    p = s.players[who],
    a = s.lots[id];
  if (op === "roll") return "roll";
  const options = choices(s).filter((c) => !c.disabled);
  const find = (k) => options.find((c) => c.key === k);
  const reserve = [500, 650, 350, 450][who];
  const affordable = (k, buffer = reserve) => find(k)?.cost + buffer <= p.cash;
  const rivals = s.players.filter((x) => x !== p && !x.out);
  // Evaluate expected rent across all remaining visitors, not only the weakest one.
  const grey = rivals.reduce((n, x) => n + multiplier(true, p.power, x.power), 0) / rivals.length;
  const preferGrey = grey > multiplier(false, p.power, 0) + [6, 18, -6, 2][who];
  switch (op) {
    case "income":
      return chooseIncome(s, p, rivals, reserve);
    case "buy":
      return p.cash >= map[id].price + reserve ? (preferGrey ? "grey" : "white") : "skip";
    case "upgrade":
      return affordable("up", reserve * 0.65) ? "up" : "skip";
    case "acquire": {
      const key = preferGrey ? "takeGrey" : "takeWhite";
      if (s.prompt.raised) return affordable(key, 100) ? key : "skip";
      const cost = quote(s, id, p),
        seller = s.players[a.owner];
      // Paying a fee or losing upgrades on reset is only worth it with a cash cushion.
      if (cost > map[id].price && p.cash - cost < Math.max(2000, seller.cash)) return "skip";
      if ((a.level === 1 || (seller.cash > 3000 && p.cash > 5000)) && affordable(key)) return key;
      if (
        find("fund") &&
        a.level === 1 &&
        p.cash < cost &&
        p.cash > reserve * 0.6 &&
        owned(s, p).some((t) => t.price <= 200 && p.cash + proceeds(s, t.id) >= cost + 100)
      )
        return "fund";
      return "skip";
    }
    case "debt": {
      if (!funding) return find("confirm") ? "confirm" : "auto";
      const target = quote(s, id, p) + 100;
      if (p.cash >= target) return "confirm";
      const t = owned(s, p).find((t) => t.price <= 200 && p.cash + proceeds(s, t.id) >= target);
      return t ? "sell:" + t.id : "confirm";
    }
    case "bail":
      return p.cash > reserve + 500 && owned(s, p).length < 8 ? "pay" : "skip";
    case "station":
      return affordable("station", reserve * 1.35) ? "station" : "skip";
    case "air":
    case "rail": {
      const risk = (pos, shield) => {
        if (shield) return 0;
        let total = 0;
        for (let d = 2; d <= 12; d++) {
          const i = (pos + d) % 72;
          if (s.lots[i])
            total += (6 - Math.abs(7 - d)) * (station(i) ? stationDue(s, i, p) : toll(s, i, p).due);
        }
        return total / 36;
      };
      const dest = nextTile(p, op).id;
      const k = op === "rail" ? "train" : "fly:" + dest;
      const ride = find(k);
      if (!ride) return "skip";
      const reward = op === "rail" && crossesHome(p, p.pos, (dest - p.pos + 72) % 72);
      const due = stationDue(s, dest, p);
      const keepShield = p.shield && (!s.lots[dest] || s.lots[dest].owner === p.id);
      if (!reward && due > p.cash) return "skip";
      return reward || risk(p.pos, p.shield) > risk(dest, keepShield) + due ? k : "skip";
    }
  }
}

import { nextTile, crossesHome, map, choices, owned, value, rent } from "./rules.mjs?v=2";
export function decide(s) {
  const { who, op, id } = s.prompt,
    p = s.players[who],
    a = s.lots[id];
  const options = choices(s).filter((c) => !c.disabled);
  const has = (k) => options.some((c) => c.key === k);
  const reserve = [90, 135, 45, 100][who];
  const target = [20, 12, 25, 42][who];
  const affordable = (k) => options.some((c) => c.key === k && p.cash >= c.cost + reserve);
  switch (op) {
    case "roll":
      return "roll";
    case "income":
      return p.cash < 300 || p.power >= target ? "cash" : "power";
    case "buy":
      if (affordable("grey") && (who !== 1 || p.power >= 20)) return "grey";
      if (affordable("white")) return "white";
      return affordable("grey") ? "grey" : "skip";
    case "upgrade":
      return affordable("up") ? "up" : "skip";
    case "acquire":
      return affordable("take") && options[0].cost <= value(id, a) * (a.grey ? 1.55 : 1.32) ? "take" : "skip";
    case "bail":
      return p.cash > 650 && owned(s, p).length < 6 ? "pay" : "skip";
    case "debt":
      return "auto";
    case "air":
    case "rail": {
      const risk = (pos) =>
        [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((n, d) => {
          const i = (pos + d) % map.length,
            b = s.lots[i];
          return n + ((6 - Math.abs(7 - d)) * (b && b.owner !== who ? rent(i, b) : 0)) / 36;
        }, 0);
      if (op === "rail") {
        const dest = nextTile(p, "rail").id;
        return has("train") &&
          p.cash > 130 &&
          (crossesHome(p, p.pos, (dest - p.pos + 72) % 72) || risk(p.pos) > risk(dest) + 30)
          ? "train"
          : "skip";
      }
      const best = options
        .sort((a, b) => risk(Number(a.key.slice(4))) - risk(Number(b.key.slice(4))))
        .find((x) => x.key !== "skip");
      return best && p.cash > 200 && risk(p.pos) > risk(Number(best.key.slice(4))) + 80 ? best.key : "skip";
    }
  }
}

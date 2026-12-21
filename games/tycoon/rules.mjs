import { cards } from "./cards.mjs?v=10";
export { cards };
const deckEdition = 2;
export const cardCode = (type, i) => (type === "good" ? "J" : "M") + String(i + 1).padStart(2, "0");
// Amounts are whole 万元. Only the caller supplies wall time. All randomness
// and queued work are part of the snapshot, so resuming never rolls twice.
export const cities = ["林州", "京州", "吕州", "岩台", "端州", "平州"];
export const kinds = {
  lot: "地块",
  income: "收入",
  good: "机会",
  fate: "命运",
  rail: "高铁",
  air: "机场",
  jail: "监狱",
  road: "高速",
};
const streets = [
  "新桥街 松岭 机车厂 青石巷 林北路 北山街 锦绣坊 环湖路 锻造厂",
  "汉东路 梅园 市府街 江北里 学府路 光明区 长安巷",
  "南苑 云顶 金融街 恒丰里 国贸港 滨江路 天汇 万象城",
  "港湾路 海角 星沙湾 潮汐路 帆船港 湾仔 灯塔街 珊瑚滩",
  "东湖路 科技园 新城 创业街 体育馆 会展城 春和里 科创街 中央路",
  "金穗村 稻香里 清河镇 茶山 桃源路 梨园",
];
// Streets and prices follow lot order within each city. Home flags overlay the board.
const spaces = {
  income: [4, 14, 28, 40, 50, 64],
  good: [2, 16, 34, 38, 54, 62],
  fate: [26, 52, 68],
  rail: [6, 18, 42, 66],
  air: [12, 60],
  road: [30],
  jail: [22, 46, 70],
};
export function homes(count) {
  return { 2: [0, 36], 3: [0, 24, 48], 4: [0, 14, 36, 50] }[count];
}
// New lots cost 300 万. Existing lots retain their names and prices.
const prices = [
  [300, 200, 500, 100, 1000, 300, 200, 300, 300],
  [300, 200, 800, 100, 300, 500, 300],
  [300, 200, 500, 100, 800, 300, 300, 500],
  [300, 200, 500, 100, 1000, 300, 200, 300],
  [300, 300, 200, 800, 100, 300, 500, 300, 300],
  [200, 500, 100, 800, 300, 500],
];
export const version = 5;
export const map = cities.flatMap((city, d) => {
  const row = Array.from(
    { length: 12 },
    (_, j) => Object.keys(spaces).find((k) => spaces[k].includes(d * 12 + j)) ?? "lot",
  );
  const names = streets[d].split(" ");
  let nextLot = 0;
  return row.map((kind, j) => {
    const lot = kind === "lot" ? nextLot++ : -1;
    return {
      id: 12 * d + j,
      city,
      d,
      kind,
      name: kind === "lot" ? names[lot] : city + kinds[kind],
      cash: kind !== "income" ? 0 : 1100,
      points: kind !== "income" ? 0 : 45,
      price: kind === "lot" ? prices[d][lot] : kind === "rail" ? 600 : kind === "air" ? 800 : 0,
    };
  });
});
export const profiles = ["稳健", "实业", "进取", "谋略"];
export const station = (id) => ["rail", "air"].includes(map[id].kind);
export const stationRate = (id) => (map[id].kind === "rail" ? 150 : 250);
export function stationDue(s, id, p) {
  const owner = s.lots[id]?.owner;
  return owner == null || owner === p.id || p.shield ? 0 : stationRate(id);
}
export const assetCost = (id, level = 1) => (map[id].price * [0, 100, 50, 80, 120][level]) / 100;
export const value = (id, a) => (map[id].price * [0, 100, 150, 230, 350][a.level]) / 100;
export const rent = (id, a) => (value(id, a) * 40) / 100;
export const multiplier = (grey, owner, visitor) =>
  grey ? Math.max(50, Math.min(225, 100 + (owner - visitor) * 0.6)) : Math.min(120, 100 + owner * 0.2);
export function toll(s, id, visitor) {
  const a = s.lots[id],
    owner = s.players[a.owner];
  const base = rent(id, a),
    pct = multiplier(a.grey, owner.power, visitor.power);
  const frozen = a.grey && s.tick < s.freeze;
  const sum = frozen || owner.id === visitor.id ? 0 : Math.round((base * pct) / 100);
  return { base, pct, sum, frozen, due: visitor.shield ? 0 : sum };
}
// The previous owner receives the current value. Only the buyer pays the surcharge.
export function acquisition(s, id, buyer) {
  const lot = s.lots[id];
  if (!lot || map[id]?.kind !== "lot" || lot.owner === buyer.id) return null;
  const owner = s.players[lot.owner];
  const rate = buyer.power > owner.power ? 100 : buyer.power === owner.power ? 110 : 120;
  const base = value(id, lot);
  const total = Math.round((base * rate) / 100);
  return { rate, base, fee: total - base, total };
}
export function quote(s, id, p) {
  return acquisition(s, id, p)?.total ?? null;
}
export const holdings = (s, p) => map.filter((t) => s.lots[t.id]?.owner === p.id);
// Ordinary industries exclude stations, even when a station has an owner.
export const owned = (s, p) => holdings(s, p).filter((t) => t.kind === "lot");
const alive = (s) => s.players.filter((p) => !p.out);
function rand(s, n) {
  s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
  return Math.floor((s.seed / 4294967296) * n);
}
const pick = (s, list) => list[rand(s, list.length)];
function extreme(s, list, score) {
  const best = Math.max(...list.map(score));
  return pick(
    s,
    list.filter((x) => score(x) === best),
  );
}
function log(s, text) {
  s.log.push({ round: s.round, text });
  if (s.log.length > 80) s.log.shift();
}
function power(p, n) {
  p.power = Math.max(0, p.power + n);
}
const job = (op, p, more = {}) => ({ op, who: p.id, ...more });
const push = (s, ...tasks) => s.queue.unshift(...tasks);
const land = (p, source = "walk") => job("land", p, { id: p.pos, source });
const charge = (p, sum, to = null) => job("charge", p, { sum, to });
const ask = (s, op, p, more = {}) => (s.prompt = job(op, p, more));
export function create(count, seed, humanSeats = [0]) {
  if (![2, 3, 4].includes(count)) throw Error("人数错误");
  const players = Array.from({ length: count }, (_, id) => ({
    id,
    name: humanSeats.includes(id)
      ? humanSeats.length === 1
        ? "你"
        : "玩家" + (id + 1)
      : ["程远", "林小满", "周明川", "乔安"][id],
    human: humanSeats.includes(id),
    cash: 3500,
    power: 0,
    pos: homes(count)[id],
    home: homes(count)[id],
    jail: 0,
    shield: false,
    out: false,
  }));
  const s = {
    version,
    players,
    seed,
    order: [],
    turn: 0,
    round: 1,
    queue: [],
    log: [],
    lots: {},
    winner: null,
    dice: [],
    prompt: null,
    chain: 0,
    freeze: 0,
    tick: 0,
    revision: 0,
    fx: null,
    deckEdition,
    decks: { good: [], fate: [] },
  };
  const ids = players.map((p) => p.id);
  while (ids.length) s.order.push(ids.splice(rand(s, ids.length), 1)[0]);
  log(s, "出发顺序 · " + s.order.map((i) => players[i].name).join(" → "));
  start(s);
  return s;
}
function start(s) {
  s.chain = 0;
  const p = s.players[s.order[s.turn]];
  ask(s, p.jail ? "bail" : "roll", p);
}
function end(s) {
  do {
    s.tick++;
    if (++s.turn === s.order.length) {
      s.turn = 0;
      s.round++;
    }
  } while (s.players[s.order[s.turn]].out);
  start(s);
}
export function crossesHome(p, from, distance) {
  const ahead = (p.home - from + 72) % 72 || 72;
  return distance >= ahead;
}
function move(s, p, dest, mode, source) {
  const from = p.pos;
  p.pos = dest % 72;
  p.jail = 0;
  s.fx = { kind: mode, who: p.id, from, to: p.pos };
  log(s, p.name + "抵达" + map[p.pos].name);
  const reward = (mode === "walk" || mode === "rail") && crossesHome(p, from, dest - from);
  if (!(reward && p.pos === p.home && map[p.home].kind === "income")) push(s, land(p, source));
  if (reward) push(s, job("income", p, { id: p.home, bonus: true }));
}
function eliminate(s, p) {
  p.out = true;
  for (const t of holdings(s, p)) delete s.lots[t.id];
  log(s, p.name + "出局，名下地块重新开放");
  if (alive(s).length === 1) {
    s.winner = alive(s)[0].id;
    s.prompt = null;
    s.queue = [];
    log(s, s.players[s.winner].name + "成为最后的大亨！");
  }
}
export function proceeds(s, id, cut = false) {
  const a = s.lots[id];
  return (cut ? assetCost(id, a.level) : value(id, a)) / 2;
}
export function saleLots(s) {
  const q = s.prompt;
  if (q?.op !== "debt") return [];
  const p = s.players[q.who];
  return p.cash < q.sum ? holdings(s, p) : owned(s, p);
}
function settle(s, p, q, now, concede = false) {
  if (!concede && p.cash < q.sum && holdings(s, p).length) {
    ask(s, "debt", p, { sum: q.sum, to: q.to, id: q.id, until: q.until ?? now + 60000 });
    return;
  }
  const paid = Math.min(q.sum, p.cash);
  p.cash -= paid;
  const recipient = s.players[q.to];
  if (recipient && !recipient.out) recipient.cash += paid;
  log(s, p.name + "支付 " + paid + " 万" + (recipient ? " 给" + recipient.name : ""));
  if (paid < q.sum || concede) eliminate(s, p);
}
function sell(s, p, id, cut) {
  const a = s.lots[id],
    amount = proceeds(s, id, cut);
  p.cash += amount;
  if (cut) a.level--;
  else delete s.lots[id];
  log(
    s,
    p.name + "变卖" + map[id].name + (cut ? "至 " + a.level + " 级" : "整块") + "，回收 " + amount + " 万",
  );
}
function debt(s, p, q, key, now) {
  if (key.includes(":")) {
    const [action, id] = key.split(":");
    sell(s, p, +id, action === "cut");
    // Manual sales never pay early, even after crossing the amount owed.
    if (p.cash >= q.sum || holdings(s, p).length) {
      s.prompt = q;
      return;
    }
  } else if (key === "auto" || key === "quit") {
    const sorted = holdings(s, p).sort((a, b) => proceeds(s, a.id) - proceeds(s, b.id));
    for (const t of sorted) {
      if (p.cash >= q.sum) break;
      const a = s.lots[t.id];
      while (a.level > 1 && p.cash < q.sum) sell(s, p, t.id, true);
      if (p.cash < q.sum) sell(s, p, t.id, false);
    }
  }
  if (q.funding) {
    ask(s, "acquire", p, { id: q.id, raised: true });
    log(s, p.name + "结束筹款，现金 " + p.cash + " 万");
  } else settle(s, p, q, now, key === "quit");
}
export function worth(s, p) {
  return holdings(s, p).reduce((n, t) => n + value(t.id, s.lots[t.id]), p.cash);
}
export function nextTile(p, kind) {
  return [...map.slice(p.pos + 1), ...map.slice(0, p.pos)].find((t) => t.kind === kind);
}

// Facts are read at draw time. Movement and payment use the same queue as a normal turn.
function cardContext(s, p, cityIds, sites, type) {
  const players = alive(s),
    others = players.filter((x) => x !== p);
  const assets = holdings(s, p),
    lots = assets.filter((t) => t.kind === "lot");
  const here = map[p.pos].d,
    home = map[p.home].d;
  const level = (t) => s.lots[t.id].level;
  const best = (pool, score) => (pool.length ? extreme(s, pool, score) : null);
  const richest = () => best(others, (x) => worth(s, x));
  const total = lots.reduce((v, t) => v + value(t.id, s.lots[t.id]), 0);
  const percent = (n, pct) => Math.round((n * pct) / 100);
  const need = (test, why) => {
    if (!test) log(s, why);
    return !!test;
  };
  const mark = (ids) => {
    cityIds.push(...ids);
    if (ids.length) log(s, "涉及城市：" + ids.map((i) => cities[i]).join("、"));
    return ids;
  };
  const group = (pool, min = 1) => {
    const counts = new Map();
    for (const t of pool) counts.set(t.d, (counts.get(t.d) ?? 0) + 1);
    return [...counts.keys()].filter((d) => counts.get(d) >= min);
  };
  return {
    p,
    players,
    others,
    lots,
    here,
    home,
    level,
    total,
    best,
    richest,
    percent,
    need,
    group,
    mark,
    local: lots.filter((t) => t.d === home),
    rail: assets.filter((t) => t.kind === "rail").length,
    air: assets.filter((t) => t.kind === "air").length,
    white: lots.filter((t) => !s.lots[t.id].grey),
    grey: lots.filter((t) => s.lots[t.id].grey),
    improved: lots.filter((t) => level(t) > 1),
    unfinished: lots.filter((t) => level(t) < 4),
    highest: Math.max(0, ...lots.map((t) => t.price)),
    rebate: Math.min(400, percent(total - lots.reduce((v, t) => v + t.price, 0), 10)),
    levels: (n) => lots.filter((t) => level(t) === n),
    regions: (pool, min) => mark(group(pool, min)),
    cheapest: (pool) => best(pool, (t) => -t.price),
    poorest: (pool) => best(pool, (x) => -x.cash),
    superior: () =>
      best(
        others.filter((x) => x.power > p.power),
        (x) => x.power,
      ),
    random: (pool) => (pool.length ? pick(s, pool) : null),
    roll() {
      const n = rand(s, 6) + 1;
      log(s, "判定骰：" + n + " 点");
      return n;
    },
    gain(n, why = "现金奖励为 0", to = p) {
      if (need(n > 0, why)) to.cash += n;
    },
    power(n, why = "权力不变", to = p) {
      if (need(n !== 0, why) && need(n > 0 || to.power > 0, to.name + "权力已为 0")) power(to, n);
    },
    pay(n, why = "应付金额为 0", to = null) {
      if (need(n > 0, why)) push(s, charge(p, n, to?.id ?? null));
    },
    adjust(t, delta, why) {
      if (!need(t, why)) return;
      const a = s.lots[t.id],
        from = a.level;
      a.level += delta;
      sites.push(t.id);
      log(s, t.name + " " + from + " → " + a.level + " 级");
    },
    grant(cap, grey) {
      const t = this.random(map.filter((t) => t.kind === "lot" && !s.lots[t.id] && t.price <= cap));
      if (!need(t, "没有符合地价的无主地块")) return;
      s.lots[t.id] = { owner: p.id, level: 1, grey };
      sites.push(t.id);
      log(s, p.name + "获得" + t.city + "市" + t.name + "（一级" + (grey ? "灰" : "白") + "产）");
    },
    remove(t, why) {
      if (!need(t, why)) return;
      delete s.lots[t.id];
      sites.push(t.id);
      log(s, t.name + "被收回，恢复无主");
    },
    give(t, to) {
      if (!need(t, "没有一级灰产")) return;
      s.lots[t.id].owner = to.id;
      sites.push(t.id);
      log(s, p.name + "将" + t.name + "赠给" + to.name);
    },
    ahead(travel) {
      for (let i = 1; i < map.length; i++) {
        const id = (p.pos + i) % map.length,
          a = s.lots[id];
        if (a && a.owner !== p.id && station(id) === travel) {
          sites.push(id);
          log(s, "前方最近：" + map[id].name);
          return s.players[a.owner];
        }
      }
    },
    neighbor() {
      return this.random(others.filter((x) => owned(s, x).some((t) => t.d === here)));
    },
    go(kind) {
      const mode = kind === "air" ? "air" : "transfer";
      move(s, p, nextTile(p, kind).id, mode, type);
    },
    swap() {
      const b = richest();
      if (!need(b.pos !== p.pos, "与" + b.name + "处于同一格，不交换")) return;
      s.fx = { kind: "swap", who: p.id, other: b.id, from: p.pos, to: b.pos };
      [p.pos, b.pos] = [b.pos, p.pos];
      p.jail = b.jail = 0;
      log(s, p.name + "与" + b.name + "交换位置");
      push(s, land(p, type), land(b, type));
    },
  };
}
function resolveCard(s, p, type) {
  // Old decks contain indexes into a different list. Retain the match, but start fresh draw piles.
  if (s.deckEdition !== deckEdition) {
    s.decks = { good: [], fate: [] };
    s.deckEdition = deckEdition;
  }
  const deck = s.decks[type];
  if (!deck.length) deck.push(...cards[type].keys());
  const index = deck.splice(rand(s, deck.length), 1)[0];
  const [name, detail, effect] = cards[type][index],
    code = cardCode(type, index);
  log(s, p.name + "抽到「" + code + " " + name + "」" + detail);
  const entry = s.log.at(-1),
    pending = s.queue.length;
  const before = s.players.map((x) => ({ ...x })),
    cityIds = [],
    sites = [];
  effect(cardContext(s, p, cityIds, sites, type));
  for (const x of s.players) {
    const old = before[x.id];
    if (x.power !== old.power) log(s, x.name + "权力 " + old.power + " → " + x.power);
    if (x.cash !== old.cash)
      log(s, x.name + "现金 " + old.cash + " → " + x.cash + " 万（+" + (x.cash - old.cash) + " 万）");
    if (x.shield !== old.shield) log(s, x.name + (x.shield ? "获得一次免租" : "失去免租待遇"));
  }
  for (const q of s.queue.slice(0, s.queue.length - pending)) {
    if (q.op === "charge")
      log(s, p.name + "应付 " + q.sum + " 万" + (q.to != null ? " 给" + s.players[q.to].name : ""));
  }
  const result = s.log
    .slice(s.log.indexOf(entry) + 1)
    .map((e) => e.text)
    .join("；");
  s.fx = { ...s.fx, card: name, code, detail, result, type, who: p.id, cityIds, sites };
}
// Only a direct visit can offer purchase or departure. A ride ends at its destination.
function visitStation(s, p, t, source) {
  const lot = s.lots[t.id],
    terminal = source === "ride";
  if (!lot) {
    if (!terminal) ask(s, "station", p, { id: t.id });
    return;
  }
  if (lot.owner === p.id) {
    if (!terminal) ask(s, t.kind, p, { id: t.id });
    return;
  }
  const owner = s.players[lot.owner];
  const free = source === "good";
  const due = free ? 0 : stationDue(s, t.id, p);
  if (!free && p.shield) p.shield = false;
  const title = t.name + " · " + p.name + (due ? "应付 " + owner.name + " " + due + " 万" : "免租");
  const detail =
    (free ? "机会卡免除本次过路费" : !due ? "已使用一次免租待遇" : "抵达他人站点") +
    (terminal ? "，本次行程结束" : due ? "，付清后可选择出发或停留" : "，可选择出发或停留");
  log(s, title + "。" + detail);
  s.fx = { kind: "rent", title, detail };
  // Queued departure resumes after liquidation, and is skipped if this visitor goes bankrupt.
  if (!terminal) push(s, job("depart", p, { id: t.id }));
  if (due) push(s, { ...charge(p, due, owner.id), rent: true, id: t.id });
}
function tile(s, p, t, source) {
  if (p.pos !== t.id) return;
  if (++s.chain > 16) {
    log(s, "连锁达到上限，结束本回合");
    s.queue = [];
    return;
  }
  switch (t.kind) {
    case "income":
      ask(s, "income", p, { id: t.id });
      break;
    case "road": {
      const n = 1 + rand(s, 6);
      log(s, p.name + "驶上高速，再前进 " + n + " 格");
      push(s, job("walk", p, { steps: n }));
      break;
    }
    case "rail":
    case "air":
      visitStation(s, p, t, source);
      break;
    case "jail":
      p.jail = 2;
      log(s, p.name + "入狱，暂停 2 回合");
      break;
    case "good":
    case "fate": {
      resolveCard(s, p, t.kind);
      break;
    }
    case "lot": {
      const a = s.lots[t.id];
      if (!a) ask(s, "buy", p, { id: t.id });
      else if (a.owner === p.id) {
        if (a.level < 4) ask(s, "upgrade", p, { id: t.id });
        else log(s, t.name + "已满级");
      } else {
        const owner = s.players[a.owner],
          { frozen, sum, due } = toll(s, t.id, p);
        const shield = sum > 0 && p.shield;
        if (shield) p.shield = false;
        push(s, job("acquire", p, { id: t.id }));
        const detail = frozen
          ? "巡视停业，本次免租"
          : shield
            ? "已使用一次免租待遇"
            : "收购价 " + quote(s, t.id, p) + " 万";
        const title =
          t.name +
          " · " +
          p.name +
          (due ? (p.cash >= due ? "支付 " : "应付 ") + owner.name + " " + due + " 万" : "免租");
        log(s, title + "。" + detail);
        s.fx = { kind: "rent", title, detail };
        if (due) push(s, { ...charge(p, due, a.owner), rent: true, id: t.id });
      }
    }
  }
}
function execute(s, q, now) {
  const p = s.players[q.who];
  if (p.out) return;
  switch (q.op) {
    case "walk":
      move(s, p, p.pos + q.steps, "walk");
      break;
    case "land":
      tile(s, p, map[q.id], q.source);
      break;
    case "depart":
      ask(s, map[q.id].kind, p, { id: q.id });
      break;
    case "income":
      if (q.bonus) {
        p.cash += 800;
        log(s, p.name + "经过个人起点，固定到账 800 万");
      }
      s.prompt = q;
      break;
    case "acquire":
      s.prompt = q;
      break;
    case "charge":
      settle(s, p, q, now);
      break;
  }
}
// The guaranteed 800 is credited before presenting the home choice.
const homeChoice = { cash: 500, points: 40 };
export function incomeChoice(q) {
  return q.bonus ? homeChoice : map[q.id];
}
export function choices(s) {
  if (!s.prompt) return [];
  const { op, who, id, sum } = s.prompt,
    p = s.players[who],
    a = s.lots[id];
  const make = (key, label, cost = 0) => ({ key, label, cost, disabled: cost > p.cash });
  const skip = make("skip", "放弃");
  switch (op) {
    case "roll":
      return [make("roll", "掷骰子")];
    case "income":
      return [
        make("cash", "领取 " + incomeChoice(s.prompt).cash + " 万"),
        make("power", "增加 " + incomeChoice(s.prompt).points + " 权力"),
      ];
    case "buy":
      return [make("white", "购买白产", map[id].price), make("grey", "购买灰产", map[id].price), skip];
    case "upgrade":
      return [make("up", "升级至 " + (a.level + 1) + " 级", assetCost(id, a.level + 1)), skip];
    case "acquire": {
      const cost = quote(s, id, p);
      if (cost == null) return [skip];
      const options = [make("takeWhite", "收购为一级白产", cost), make("takeGrey", "收购为一级灰产", cost)];
      if (!s.prompt.raised && owned(s, p).length) options.push(make("fund", "变卖普通产业筹款"));
      return [...options, skip];
    }
    case "bail":
      return [make("pay", "支付保释金", 100), make("skip", "服刑一回合")];
    case "station":
      return [make("station", "购买" + kinds[map[id].kind], map[id].price), make("skip", "不购买")];
    case "rail":
    case "air": {
      // Older snapshots may contain an offer to travel from an unowned station.
      if (!a) return [skip];
      const ride = (t) => {
        const due = stationDue(s, t.id, p);
        const label =
          (op === "rail" ? "前往" : "飞往") + t.city + (due ? " · 到站付 " + due + " 万" : " · 到站免费");
        return make(op === "rail" ? "train" : "fly:" + t.id, label);
      };
      const destinations =
        op === "rail" ? [nextTile(p, op)] : map.filter((t) => t.kind === "air" && t.id !== id);
      return [...destinations.map(ride), skip];
    }
    case "debt": {
      const list = saleLots(s).flatMap((t) => {
        const lot = s.lots[t.id];
        const rows = [make("sell:" + t.id, "整块卖出 · +" + proceeds(s, t.id) + " 万")];
        if (lot.level > 1) rows.unshift(make("cut:" + t.id, "降一级 · +" + proceeds(s, t.id, true) + " 万"));
        return rows;
      });
      if (s.prompt.funding) return [...list, make("confirm", "结束筹款")];
      return [
        ...list,
        p.cash >= sum ? make("confirm", "确认支付") : make("auto", "自动变卖并支付"),
        make("quit", "认输出局"),
      ];
    }
  }
}
// One atomic transition. Call with no key to resolve one queued effect.
export function step(s, key, now = Date.now()) {
  const entry = s.log.at(-1),
    action = s.prompt ?? s.queue[0];
  if (!transition(s, key, now)) return false;
  if (s.log.at(-1) === entry) return true;
  // Keep the map responsive while the same 60-second liquidation window is open.
  if (action?.op === "debt" && s.prompt?.op === "debt") return true;
  const lines = s.log.slice(s.log.indexOf(entry) + 1).map((e) => e.text);
  if (s.fx?.kind === "build") s.fx.detail = lines[0];
  if (!s.fx) {
    const out = action?.who != null && s.players[action.who].out;
    if (out || action?.op === "debt" || !action?.rent) {
      const title = out
        ? "破产出局"
        : action?.op === "debt"
          ? "资产清算"
          : action?.op === "charge"
            ? "支付完成"
            : "判定结果";
      s.fx = { kind: out ? "bankrupt" : "notice", title, detail: lines.join("；") };
    }
  }
  return true;
}
function transition(s, key, now) {
  if (s.winner !== null) return false;
  const q = s.prompt;
  if (q?.op === "debt" && now >= q.until) key = s.players[q.who].cash >= q.sum ? "confirm" : "auto";
  const c = q && choices(s).find((x) => x.key === key && !x.disabled);
  if ((q && !c) || (!q && key != null)) return false;
  s.fx = null;
  s.revision++;
  if (!q) {
    if (s.queue.length) execute(s, s.queue.shift(), now);
    else end(s);
    return true;
  }
  const p = s.players[q.who];
  s.prompt = null;
  p.cash -= c.cost;

  switch (q.op) {
    case "roll": {
      s.dice = [1 + rand(s, 6), 1 + rand(s, 6)];
      s.fx = { kind: "roll", who: p.id };
      log(s, p.name + "掷出 " + s.dice.join(" + "));
      push(s, job("walk", p, { steps: s.dice[0] + s.dice[1] }));
      break;
    }
    case "income": {
      const { cash: n, points } = incomeChoice(q);
      const before = p.power;
      if (key === "cash") p.cash += n;
      else power(p, points);
      log(s, key === "cash" ? p.name + "领取 " + n + " 万" : p.name + "权力 " + before + " → " + p.power);
      break;
    }
    case "bail":
      if (key === "pay") {
        p.jail = 0;
        ask(s, "roll", p);
        log(s, p.name + "支付 100 万保释出狱");
      } else {
        p.jail--;
        log(s, p.name + "服刑一回合，余 " + p.jail + " 回合");
      }
      break;
    case "debt":
      debt(s, p, q, key, now);
      break;
    case "buy":
    case "upgrade":
    case "acquire": {
      if (key === "skip") break;
      const a = s.lots[q.id];
      if (key === "fund") {
        ask(s, "debt", p, { id: q.id, funding: true, sum: 0, until: now + 60000 });
        break;
      }
      let receipt = "";
      if (q.op === "acquire") {
        const { base, fee } = acquisition(s, q.id, p);
        const seller = s.players[a.owner];
        seller.cash += base;
        receipt = "，" + seller.name + "收取 " + base + " 万" + (fee ? "，系统收取 " + fee + " 万" : "");
        s.lots[q.id] = { owner: p.id, grey: key === "takeGrey", level: 1 };
      } else if (key === "up") a.level++;
      else s.lots[q.id] = { owner: p.id, grey: key === "grey", level: 1 };
      s.fx = { kind: "build", id: q.id, who: p.id };
      log(
        s,
        p.name +
          "花 " +
          c.cost +
          " 万" +
          (q.op === "acquire" ? "收购" : key === "up" ? "升级" : "买入") +
          map[q.id].name +
          "（" +
          (s.lots[q.id].grey ? "灰产" : "白产") +
          s.lots[q.id].level +
          "级）" +
          receipt,
      );
      break;
    }
    case "station":
      if (key === "station") {
        s.lots[q.id] = { owner: p.id, level: 1 };
        log(s, p.name + "花 " + c.cost + " 万买入" + map[q.id].name);
        ask(s, map[q.id].kind, p, { id: q.id });
      }
      break;
    case "rail":
    case "air": {
      if (key === "skip") break;
      const rail = q.op === "rail";
      const dest = rail ? nextTile(p, "rail").id : Number(key.slice(4));
      log(s, p.name + "从" + map[q.id].name + "出发");
      move(s, p, dest + (rail && dest < p.pos ? 72 : 0), q.op, "ride");
      break;
    }
  }
  return true;
}

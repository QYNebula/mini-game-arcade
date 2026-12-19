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
  "松岭 机车厂 青石巷 林北路 锦绣坊 锻造厂 北山街",
  "汉东路 梅园 市府街 江北里 光明区 长安巷 学府路",
  "云顶 金融街 恒丰里 国贸港 天汇 万象城 滨江路",
  "海角 星沙湾 潮汐路 帆船港 灯塔街 珊瑚滩 湾仔",
  "科技园 新城 创业街 体育馆 春和里 中央路 会展城",
  "金穗村 稻香里 清河镇 茶山 桃源路 梨园 望江村",
];
// Odd indices stay buildable across map versions, so old deeds remain valid.
const spaces = {
  income: [0, 4, 10, 14, 24, 28, 36, 40, 48, 50, 58, 64],
  good: [2, 16, 26, 34, 38, 52, 54, 62],
  fate: [8, 20, 32, 44, 56, 68],
  rail: [6, 18, 42, 66],
  air: [12, 60],
  road: [30],
  jail: [22, 46, 70],
};
export function homes(count) {
  return { 2: [0, 36], 3: [0, 24, 48], 4: [0, 14, 36, 50] }[count];
}
export const map = cities.flatMap((city, d) => {
  const row = Array.from(
    { length: 12 },
    (_, j) => Object.keys(spaces).find((k) => spaces[k].includes(d * 12 + j)) ?? "lot",
  );
  const names = streets[d].split(" ");
  return row.map((kind, j) => ({
    id: 12 * d + j,
    city,
    d,
    kind,
    name: kind === "lot" ? names.shift() : city + kinds[kind],
    cash: [100, 150, 200][(d + Math.floor(j / 2)) % 3],
    price: [300, 500, 400, 300, 400, 300][d],
  }));
});
export const profiles = ["稳健", "实业", "进取", "谋略"];
export const rank = (power) =>
  ["科员", "副科长", "科长", "副处长", "处长", "副厅长", "厅长", "副省长", "省长", "省委书记"][
    Math.min(9, Math.floor(power / 10))
  ];
export const assetCost = (id, grey) => map[id].price * (grey ? 0.6 : 1);
export const value = (id, a) => assetCost(id, a.grey) * a.level;
export const limits = [10, 25, 40, 60];
export const protection = (power) => limits.filter((n) => power >= n).length;
export const rent = (id, a) =>
  a.level
    ? Math.round(map[id].price * (a.grey ? [0.65, 1.35, 2.1, 3] : [0.5, 1.1, 1.75, 2.5])[a.level - 1])
    : 0;
// Protection changes income only. Title, sale value and buyout use the physical level.
export function operation(s, id) {
  const a = s.lots[id];
  const frozen = a.grey && s.tick < s.freeze;
  const level = !a.grey ? a.level : frozen ? 0 : Math.min(a.level, protection(s.players[a.owner].power));
  const status = frozen ? "巡视停业" : !level ? "停业" : level < a.level ? "降至" + level + "级" : "";
  return { level, status, base: rent(id, { ...a, level }) };
}
export function toll(s, id, visitor) {
  const a = s.lots[id],
    op = operation(s, id);
  const diff = visitor.power - s.players[a.owner].power;
  const pct = !a.grey ? 100 : diff >= 40 ? 0 : diff >= 20 ? 50 : diff <= -20 ? 120 : 100;
  return { ...op, pct, sum: Math.round((op.base * pct) / 100) };
}
export function quote(id, a, diff) {
  const i = diff <= -20 ? 0 : diff < 0 ? 1 : diff === 0 ? 2 : diff < 20 ? 3 : 4;
  const pct = (a.grey ? [200, 150, 120, 100, 60] : [0, 200, 180, 150, 130])[i];
  return { cost: Math.ceil((value(id, a) * pct) / 100), pct };
}
export const owned = (s, p) => map.filter((t) => s.lots[t.id]?.owner === p.id);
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
  p.power = Math.min(100, Math.max(0, p.power + n));
}
const job = (op, p, more = {}) => ({ op, who: p.id, ...more });
const push = (s, ...tasks) => s.queue.unshift(...tasks);
const land = (p) => job("land", p, { id: p.pos });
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
    cash: 1500,
    power: 0,
    pos: homes(count)[id],
    home: homes(count)[id],
    jail: 0,
    shield: false,
    out: false,
  }));
  const s = {
    version: 2,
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
function move(s, p, dest, mode, trigger = true) {
  const from = p.pos;
  p.pos = dest % 72;
  p.jail = 0;
  s.fx = { kind: mode, who: p.id, from, to: p.pos };
  log(s, p.name + "抵达" + map[p.pos].name);
  const reward = (mode === "walk" || mode === "rail") && crossesHome(p, from, dest - from);
  if (trigger && !(reward && p.pos === p.home)) push(s, land(p));
  if (reward) push(s, job("income", p, { id: p.home, bonus: true }));
}
function eliminate(s, p) {
  p.out = true;
  for (const t of owned(s, p)) delete s.lots[t.id];
  log(s, p.name + "出局，名下地块重新开放");
  if (alive(s).length === 1) {
    s.winner = alive(s)[0].id;
    s.prompt = null;
    s.queue = [];
    log(s, s.players[s.winner].name + "成为最后的大亨！");
  }
}
const proceeds = (s, id) => value(id, s.lots[id]) / 2;
function settle(s, p, q, now, concede = false) {
  if (!concede && p.cash < q.sum && owned(s, p).length) {
    ask(s, "debt", p, { sum: q.sum, to: q.to, until: q.until ?? now + 60000 });
    return;
  }
  const paid = Math.min(q.sum, p.cash);
  p.cash -= paid;
  const recipient = s.players[q.to];
  if (recipient && !recipient.out) recipient.cash += paid;
  log(s, p.name + "支付 " + paid + " 万" + (recipient ? " 给" + recipient.name : ""));
  if (paid < q.sum || concede) eliminate(s, p);
}
function sell(s, p, id, levels) {
  const a = s.lots[id];
  const amount = (assetCost(id, a.grey) * levels) / 2;
  p.cash += amount;
  a.level -= levels;
  if (!a.level) delete s.lots[id];
  log(
    s,
    p.name +
      "变卖" +
      map[id].name +
      (a.level ? "至 " + a.level + " 级" : "整块") +
      "，回收 " +
      amount +
      " 万",
  );
}
function debt(s, p, q, key, now) {
  if (key.includes(":")) {
    const [action, id] = key.split(":");
    sell(s, p, Number(id), action === "cut" ? 1 : s.lots[id].level);
  } else {
    const sorted = owned(s, p).sort((a, b) => proceeds(s, a.id) - proceeds(s, b.id));
    for (const t of sorted) {
      if (p.cash >= q.sum) break;
      const a = s.lots[t.id];
      sell(s, p, t.id, Math.min(a.level, Math.ceil(((q.sum - p.cash) * 2) / assetCost(t.id, a.grey))));
    }
  }
  settle(s, p, q, now, key === "quit");
}
const whiteCount = (s, p) => owned(s, p).filter((t) => !s.lots[t.id].grey).length;
const canBuild = (a, p) => a.level < 4 && (!a.grey || p.power >= limits[a.level]);
export const cards = {
  good: [
    [
      "组织协调",
      "与其他玩家中总资产最高者交换位置，双方依次判定。",
      (s, p) => {
        const b = extreme(
          s,
          alive(s).filter((x) => x !== p),
          (x) => worth(s, x),
        );
        s.fx = { kind: "swap", who: p.id, other: b.id, from: p.pos, to: b.pos };
        [p.pos, b.pos] = [b.pos, p.pos];
        p.jail = b.jail = 0;
        log(s, p.name + "与" + b.name + "交换位置");
        push(s, land(p), land(b));
      },
    ],
    [
      "领导批示",
      "随机一处符合权力要求的未满级资产免费升级。",
      (s, p) => {
        const t = pick(
          s,
          owned(s, p).filter((t) => canBuild(s.lots[t.id], p)),
        );
        if (t) {
          s.lots[t.id].level++;
          log(s, t.name + "免费升至 " + s.lots[t.id].level + " 级");
        } else log(s, "没有未满级且符合权力要求的产业");
      },
    ],
    [
      "成功洗白",
      "随机一处灰产变为同级白产。",
      (s, p) => {
        const t = pick(
          s,
          owned(s, p).filter((t) => s.lots[t.id].grey),
        );
        if (t) {
          s.lots[t.id].grey = false;
          log(s, t.name + "转为白产");
        } else log(s, "没有灰产可转换");
      },
    ],
    ["打个招呼", "下次应付的过路费全免，不叠加。", (_, p) => (p.shield = true)],
    ["公款出差", "传送到前方最近的机场，可选择乘机。", (s, p) => move(s, p, nextTile(p, "air").id, "air")],
    ["年度表彰", "获得 15 点权力。", (_, p) => power(p, 15)],
    ["招商成功", "获得 100 万。", (_, p) => (p.cash += 100)],
    [
      "权力寻租",
      "每 10 点权力获得 30 万。",
      (s, p) => {
        const n = Math.floor(p.power / 10) * 30;
        p.cash += n;
        if (!n) log(s, p.name + "权力不足 10，无收益");
      },
    ],
    [
      "招商引资",
      "名下每处白产获得 30 万。",
      (s, p) => {
        const n = whiteCount(s, p);
        if (n) p.cash += 30 * n;
        else log(s, p.name + "没有白产，不发放补贴");
      },
    ],
    [
      "组织考察",
      "白产最多者获得 15 点权力。",
      (s) => {
        const target = extreme(s, alive(s), (p) => whiteCount(s, p));
        if (whiteCount(s, target)) {
          log(
            s,
            target.name +
              "有 " +
              whiteCount(s, target) +
              " 处白产" +
              (target.power === 100 ? "，权力已满" : ""),
          );
          power(target, 15);
        } else log(s, "无人持有白产，考察取消");
      },
    ],
  ],
  fate: [
    [
      "行贿",
      "权力最低者向最高者支付 150 万。",
      (s) => contrast(s, (lo, hi) => push(s, charge(lo, 150, hi.id))),
    ],
    [
      "讨好",
      "权力最低者将一处最低等级灰产赠予最高者。",
      (s) =>
        contrast(s, (lo, hi) => {
          const t = extreme(
            s,
            owned(s, lo).filter((t) => s.lots[t.id].grey),
            (t) => -s.lots[t.id].level,
          );
          if (t) {
            s.lots[t.id].owner = hi.id;
            log(s, lo.name + "将" + t.name + "送给" + hi.name);
          } else log(s, lo.name + "没有灰产");
        }),
    ],
    [
      "灰产稽查",
      "每处灰产罚款 50 万，抽卡者起依次清算。",
      (s, p) => {
        const i = s.order.indexOf(p.id);
        push(
          s,
          ...s.order
            .slice(i)
            .concat(s.order.slice(0, i))
            .map((id) => s.players[id])
            .filter((x) => !x.out)
            .map((x) => charge(x, 50 * owned(s, x).filter((t) => s.lots[t.id].grey).length))
            .filter((q) => q.sum),
        );
      },
    ],
    [
      "纪检调查",
      "权力达到 80 点的抽卡者立即入狱。",
      (s, p) => {
        if (p.power >= 80) move(s, p, nextTile(p, "jail").id, "transfer");
        else log(s, p.name + "权力 " + p.power + "，未达 80，通过调查");
      },
    ],
    [
      "靠山落马",
      "权力最高者失去 30 点权力。",
      (s) => {
        const p = extreme(s, alive(s), (x) => x.power);
        if (!p.power) log(s, "所有人的权力已为 0");
        power(p, -30);
      },
    ],
    [
      "破格提拔",
      "权力最低者获得 20 点权力。",
      (s) => {
        const p = extreme(s, alive(s), (x) => -x.power);
        if (p.power === 100) log(s, "所有人的权力已满");
        power(p, 20);
      },
    ],
    [
      "领导换届",
      "最高和最低的两人交换权力。",
      (s) =>
        contrast(s, (lo, hi) => {
          [lo.power, hi.power] = [hi.power, lo.power];
          log(s, lo.name + "与" + hi.name + "交换权力");
        }),
    ],
    [
      "巡视组进驻",
      "一轮内所有灰产暂停收租。",
      (s) => {
        s.freeze = s.tick + s.order.length;
        log(s, "全场灰产暂停收租，持续一轮");
      },
    ],
    [
      "财产公示",
      "白产最多者获得 200 万。",
      (s) => {
        const p = extreme(s, alive(s), (x) => owned(s, x).filter((t) => !s.lots[t.id].grey).length);
        if (owned(s, p).some((t) => !s.lots[t.id].grey)) {
          p.cash += 200;
          log(s, p.name + "获奖");
        } else log(s, "无人持有白产，公示无奖励");
      },
    ],
    ["审计追缴", "支付审计罚款 120 万。", (s, p) => push(s, charge(p, 120))],
    [
      "专项整治",
      "所有权力不足的灰产永久降一级，一级地块收回。",
      (s) => {
        for (const p of alive(s)) {
          const affected = owned(s, p).filter(
            (t) => s.lots[t.id].grey && s.lots[t.id].level > protection(p.power),
          );
          let removed = 0;
          for (const t of affected) {
            const a = s.lots[t.id];
            a.level--;
            if (!a.level) {
              delete s.lots[t.id];
              removed++;
            }
          }
          if (affected.length)
            log(s, p.name + "的 " + affected.length + " 处灰产受整治，其中收回 " + removed + " 处");
        }
      },
    ],
    [
      "政商勾结",
      "其他持灰产的玩家各付 80 万给权力最高者。",
      (s) => {
        const hi = extreme(s, alive(s), (p) => p.power);
        if (alive(s).every((p) => p.power === hi.power)) return log(s, "权力相等，事件取消");
        push(
          s,
          ...alive(s)
            .filter((p) => p !== hi && owned(s, p).some((t) => s.lots[t.id].grey))
            .map((p) => charge(p, 80, hi.id)),
        );
      },
    ],
    [
      "功高震主",
      "权力最高者达到 80 点时，失去 30 点权力。",
      (s) => {
        const hi = extreme(s, alive(s), (p) => p.power);
        if (hi.power >= 80) power(hi, -30);
        else log(s, "最高权力 " + hi.power + "，未达 80");
      },
    ],
  ],
};
function contrast(s, fn) {
  const lo = extreme(s, alive(s), (x) => -x.power),
    hi = extreme(s, alive(s), (x) => x.power);
  if (lo.power === hi.power) log(s, "权力相等，事件取消");
  else fn(lo, hi);
}
export function worth(s, p) {
  return owned(s, p).reduce((n, t) => n + value(t.id, s.lots[t.id]), p.cash);
}
export function nextTile(p, kind) {
  return [...map.slice(p.pos + 1), ...map.slice(0, p.pos)].find((t) => t.kind === kind);
}
function powerChange(s, p, before) {
  const affected = owned(s, p).filter((t) => {
    const a = s.lots[t.id];
    return a.grey && Math.min(a.level, protection(before)) !== Math.min(a.level, protection(p.power));
  }).length;
  return (
    p.name +
    "权力 " +
    before +
    "（" +
    rank(before) +
    "）→ " +
    p.power +
    "（" +
    rank(p.power) +
    "）" +
    (affected ? "，" + affected + " 处灰产" + (before > p.power ? "保障下降" : "恢复保障") : "")
  );
}
function resolveCard(s, p, type) {
  const deck = s.decks[type];
  if (!deck.length) deck.push(...cards[type].keys());
  const [name, detail, effect] = cards[type][deck.splice(rand(s, deck.length), 1)[0]];
  log(s, p.name + "抽到「" + name + "」" + detail);
  const entry = s.log.at(-1),
    pending = s.queue.length;
  const before = s.players.map((x) => ({ ...x }));
  effect(s, p);
  for (const x of s.players) {
    const old = before[x.id];
    if (x.power !== old.power) log(s, powerChange(s, x, old.power));
    if (x.cash !== old.cash)
      log(s, x.name + "现金 " + old.cash + " → " + x.cash + " 万（+" + (x.cash - old.cash) + " 万）");
    if (x.shield !== old.shield) log(s, x.name + "获得一次免租");
  }
  // Debts may need a human decision. Announce the obligation, then report the real payment separately.
  for (const q of s.queue.slice(0, s.queue.length - pending)) {
    if (q.op === "charge")
      log(
        s,
        s.players[q.who].name + "应付 " + q.sum + " 万" + (q.to != null ? " 给" + s.players[q.to].name : ""),
      );
  }
  if (s.log.at(-1) === entry) {
    const reason = {
      灰产稽查: "场上没有灰产",
      专项整治: "没有保障不足的灰产",
      政商勾结: "其他玩家没有灰产",
      打个招呼: "已有免租待遇，不叠加",
      年度表彰: "权力已满",
    };
    log(s, reason[name] ?? "没有符合条件的目标");
  }
  const result = s.log
    .slice(s.log.indexOf(entry) + 1)
    .map((e) => e.text)
    .join("；");
  s.fx = { ...s.fx, card: name, detail, result, type, who: p.id };
}
function tile(s, p, t) {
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
      ask(s, t.kind, p);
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
        push(s, job("acquire", p, { id: t.id }));
        const owner = s.players[a.owner],
          { status, base, pct, sum } = toll(s, t.id, p);
        const shield = sum > 0 && p.shield;
        if (shield) p.shield = false;
        const due = shield ? 0 : sum;
        const detail =
          (a.grey
            ? "灰产 " +
              a.level +
              " 级" +
              (status ? " · " + status : "") +
              "，来客权力 " +
              p.power +
              " / 业主 " +
              owner.power
            : "白产 " + a.level + " 级，按固定租金") +
          "，" +
          base +
          " 万 × " +
          pct +
          "%" +
          (shield ? "，使用免租待遇" : "");
        const title =
          t.name +
          " · " +
          p.name +
          (due ? (p.cash >= due ? "支付 " : "应付 ") + owner.name + " " + due + " 万" : "免租");
        log(s, title + "。" + detail);
        s.fx = { kind: "rent", title, detail };
        if (due) push(s, { ...charge(p, due, a.owner), rent: true });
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
      tile(s, p, map[q.id]);
      break;
    case "income":
    case "acquire":
      s.prompt = q;
      break;
    case "charge":
      settle(s, p, q, now);
      break;
  }
}
export function choices(s) {
  if (!s.prompt) return [];
  const { op, who, id, sum } = s.prompt,
    p = s.players[who],
    a = s.lots[id];
  const make = (key, label, cost = 0, pts = 0) => ({
    key,
    label,
    cost,
    pts,
    disabled: cost > p.cash || pts > p.power,
  });
  const skip = make("skip", "放弃");
  const build = (key, label, grey) => make(key, label, assetCost(id, grey), grey ? limits[a?.level ?? 0] : 0);
  switch (op) {
    case "roll":
      return [make("roll", "掷骰子")];
    case "income":
      return [
        make("cash", "领取 " + (s.prompt.bonus ? 300 : map[id].cash) + " 万"),
        make("power", "增加 " + (s.prompt.bonus ? 300 : map[id].cash) / 10 + " 权力"),
      ];
    case "buy":
      return [build("white", "购买白产", false), build("grey", "购买灰产", true), skip];
    case "upgrade":
      return [build("up", "升级至 " + (a.level + 1) + " 级", a.grey), skip];
    case "acquire": {
      const { cost, pct } = quote(id, a, p.power - s.players[a.owner].power);
      return pct ? [make("take", "强制收购 · " + pct + "%", cost), skip] : [make("skip", "权力不足，继续")];
    }
    case "bail":
      return [make("pay", "支付保释金", 100), make("skip", "服刑一回合")];
    case "rail":
      return [make("train", "前往" + nextTile(p, "rail").city, 30), skip];
    case "air":
      return [
        ...map
          .filter((t) => t.kind === "air" && t.id !== p.pos)
          .map((t) => make("fly:" + t.id, "飞往" + t.city, 80)),
        skip,
      ];
    case "debt":
      return [
        ...owned(s, p).flatMap((t) => {
          const a = s.lots[t.id];
          const list = [make("sell:" + t.id, "整块卖出 · +" + proceeds(s, t.id) + " 万")];
          if (a.level > 1)
            list.unshift(make("cut:" + t.id, "降一级 · +" + assetCost(t.id, a.grey) / 2 + " 万"));
          return list;
        }),
        make("auto", "自动变卖"),
        make("quit", "认输出局"),
      ];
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
  if (q?.op === "debt" && now >= q.until) key = "auto";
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
      const n = q.bonus ? 300 : map[q.id].cash;
      const before = p.power;
      if (key === "cash") p.cash += n;
      else power(p, n / 10);
      log(s, key === "cash" ? p.name + "领取 " + n + " 万" : powerChange(s, p, before));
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
      if (key === "take") {
        s.players[a.owner].cash += c.cost;
        a.owner = p.id;
      } else if (key === "up") a.level++;
      else s.lots[q.id] = { owner: p.id, grey: key === "grey", level: 1 };
      s.fx = { kind: "build", id: q.id, who: p.id };
      log(
        s,
        p.name +
          "花 " +
          c.cost +
          " 万" +
          (key === "take" ? "收购" : key === "up" ? "升级" : "买入") +
          map[q.id].name +
          "（" +
          (s.lots[q.id].grey ? "灰产" : "白产") +
          s.lots[q.id].level +
          "级）",
      );
      break;
    }
    case "rail": {
      if (key === "train") {
        const dest = nextTile(p, "rail").id;
        move(s, p, dest + (dest < p.pos ? 72 : 0), "rail", false);
      }
      break;
    }
    case "air":
      if (key !== "skip") move(s, p, Number(key.slice(4)), "air", false);
      break;
  }
  return true;
}

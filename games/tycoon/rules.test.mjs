import test from "node:test";
import { strict as assert } from "node:assert";
import {
  create,
  step,
  map,
  choices,
  quote,
  rent,
  toll,
  stationDue,
  multiplier,
  assetCost,
  proceeds,
  value,
  saleLots,
} from "./rules.mjs";
import { decide } from "./bot.mjs";

function fixture(count = 3) {
  const s = create(count, 1, []);
  s.order = s.players.map((p) => p.id);
  s.prompt = null;
  return s;
}
function next(s, k = null, now = 0) {
  assert.ok(step(s, k, now));
}
function land(s, id) {
  s.players[0].pos = id;
  s.queue.push({ op: "land", who: 0, id });
  next(s);
}
test("组织协调先判抽卡人入狱，再让原服刑者触发机会格", () => {
  const s = fixture();
  const [a, b] = s.players;
  b.pos = 22;
  b.jail = 1;
  b.cash = 4000;
  s.decks.good = [42];
  land(s, 2);
  assert.deepEqual([a.pos, b.pos, b.jail], [22, 2, 0]);
  next(s);
  assert.equal(a.jail, 2);
  s.decks.good = [10];
  next(s);
  assert.equal(b.power, 15);
  next(s);
  assert.deepEqual(s.prompt, { op: "roll", who: 1 });
});
test("交换后先让主动方选收入，再处理被动方抽卡", () => {
  const s = fixture(2);
  s.players[1].pos = 4;
  s.decks.good = [42];
  land(s, 2);
  next(s);
  assert.equal(s.prompt.op, "income");
  assert.equal(s.queue[0].who, 1);
  next(s, "cash");
  s.decks.good = [0];
  next(s);
  assert.deepEqual(
    s.players.map((p) => p.cash),
    [4600, 3800],
  );
});
test("高铁先领个人起点再付目的地过路费，飞机跨起点不领", () => {
  const s = fixture(),
    p = s.players[0];
  for (const id of [66, 60]) s.lots[id] = { owner: 0, level: 1 };
  for (const id of [6, 12]) s.lots[id] = { owner: 1, level: 1 };
  p.cash = 0;
  land(s, 66);
  next(s, "train");
  next(s);
  assert.equal(s.prompt.op, "income");
  next(s, "cash");
  assert.equal(p.cash, 1300);
  next(s);
  next(s);
  assert.equal(p.cash, 1150);
  assert.equal(s.prompt, null);
  land(s, 60);
  next(s, "fly:12");
  next(s);
  next(s);
  assert.equal(p.cash, 900);
  assert.equal(s.players[1].cash, 3900);
  assert.equal(s.queue.length, 0);
  assert.equal(s.prompt, null);
});
test("刚好抵达起点只领一次，权力可超过 100", () => {
  const s = fixture();
  s.players[0].pos = 68;
  s.players[0].power = 90;
  s.queue = [{ op: "walk", who: 0, steps: 4 }];
  next(s);
  next(s);
  next(s, "power");
  next(s);
  assert.equal(s.players[0].power, 130);
  assert.equal(s.players[0].cash, 4300);
  assert.deepEqual(s.prompt, { op: "buy", who: 0, id: 0 });
  next(s, "skip");
  next(s);
  assert.equal(s.prompt.who, 1);
});
function pending(sum = 200) {
  const s = fixture(2);
  s.lots = { 1: { owner: 0, grey: true, level: 1 }, 13: { owner: 0, grey: false, level: 1 } };
  s.players[0].cash = 0;
  s.queue = [{ op: "charge", who: 0, sum, to: 1 }];
  next(s);
  return s;
}
test("清算可选择资产，出售后倒计时不重置", () => {
  const s = pending();
  next(s, "sell:13", 59000);
  assert.ok(s.lots[1]);
  assert.equal(s.players[0].cash, 150);
  const t = pending();
  next(t, "sell:1", 59000);
  assert.equal(t.prompt.until, 60000);
  next(t, null, 60000);
  assert.equal(t.players[0].cash, 50);
  assert.equal(t.players[1].cash, 3700);
});
test("过期按价值低到高卖，认输和资不抵债立即结算", () => {
  const s = pending(80);
  next(s, "sell:13", 60001);
  assert.ok(s.lots[13]);
  assert.equal(s.players[0].cash, 20);
  const t = pending();
  next(t, "quit");
  assert.equal(t.winner, 1);
  assert.equal(t.players[1].cash, 3700);
  const u = pending(400);
  next(u, "auto");
  assert.equal(u.winner, 1);
  assert.equal(u.players[1].cash, 3750);
  assert.equal(step(u, null), false);
});

test("白灰同价、升级按地价累进，不能换性质", () => {
  for (const key of ["white", "grey"]) {
    const s = fixture(),
      p = s.players[0];
    p.power = 33;
    land(s, 1);
    next(s, key);
    for (const level of [2, 3, 4]) {
      land(s, 1);
      const before = structuredClone(s);
      assert.equal(step(s, "white"), false);
      assert.deepEqual(s, before);
      next(s, "up");
      assert.equal(3500 - p.cash, value(1, s.lots[1]));
      assert.equal(p.power, 33);
    }
    assert.deepEqual(
      [2, 3, 4].map((l) => assetCost(1, l)),
      [100, 160, 240],
    );
    assert.equal(proceeds(s, 1, true), 120);
    assert.equal(proceeds(s, 1), 350);
    assert.equal(rent(1, s.lots[1]), 280);
    assert.equal(s.lots[1].grey, key === "grey");
  }
});
test("白产按绝对权力，灰产按差值，预览和扣款一致", () => {
  assert.equal(multiplier(false, 15, 200), 103);
  assert.equal(multiplier(false, 250, 10), 120);
  assert.equal(multiplier(true, 5, 500), 50);
  assert.equal(multiplier(true, 500, 0), 225);
  for (const grey of [false, true])
    for (const power of [10, 41, 300]) {
      const s = fixture(),
        [guest, owner] = s.players;
      owner.power = 41;
      guest.power = power;
      s.lots[1] = { owner: 1, grey, level: 2 };
      const due = toll(s, 1, guest).due;
      assert.equal(due, Math.round((120 * multiplier(grey, 41, power)) / 100));
      land(s, 1);
      next(s);
      assert.equal(guest.cash, 3500 - due);
      assert.equal(owner.cash, 3500 + due);
      assert.equal(quote(s, 1, guest), power > 41 ? 300 : power === 41 ? 330 : 360);
      assert.equal(s.queue.length, 1);
    }
});
test("三档收购先付租，原业主只收含升级费的现值，差额从流通现金扣除", () => {
  for (const [power, cost] of [
    [42, 300],
    [41, 330],
    [40, 360],
  ]) {
    const s = fixture(2),
      [buyer, owner] = s.players;
    owner.power = 41;
    buyer.power = power;
    s.lots[1] = { owner: 1, grey: true, level: 2 };
    assert.equal(quote(s, 1, owner), null);
    const due = toll(s, 1, buyer).due;
    buyer.cash = due + cost;
    land(s, 1);
    next(s);
    next(s);
    assert.equal(buyer.cash, cost);
    assert.equal(owner.cash, 3500 + due);
    next(s, "takeWhite");
    assert.equal(buyer.cash, 0);
    assert.equal(owner.cash, 3500 + due + 300);
    assert.deepEqual(s.lots[1], { owner: 0, grey: false, level: 1 });
  }
});
test("低权玩家免租后仍按加价筹款，足额才可成交", () => {
  const s = fixture(2),
    [buyer, owner] = s.players;
  owner.power = 80;
  buyer.shield = true;
  buyer.cash = 500;
  s.lots[1] = { owner: 0, level: 1, grey: true };
  s.lots[3] = { owner: 1, level: 1, grey: false };
  land(s, 3);
  next(s);
  assert.equal(step(s, "takeWhite", 0), false);
  next(s, "fund");
  next(s, "sell:1");
  next(s, "confirm");
  next(s, "takeGrey");
  assert.equal(buyer.cash, 0);
  assert.equal(owner.cash, 4000);
  assert.equal(quote(s, 3, owner), 500);
});
test("电脑手头紧时不加价，宽裕时可向高权业主收购", () => {
  const s = fixture(2);
  s.lots[3] = { owner: 1, level: 1, grey: false };
  s.players[1].power = 50;
  s.prompt = { op: "acquire", id: 3, who: 0 };
  s.players[0].cash = 1000;
  assert.equal(decide(s), "skip");
  s.players[0].cash = 5000;
  assert.equal(decide(s), "takeWhite");
});
test("停业保留免租，免租后仍可收购", () => {
  const s = fixture(),
    p = s.players[0];
  p.shield = true;
  p.power = 1;
  s.lots[1] = { owner: 1, grey: true, level: 2 };
  s.freeze = 3;
  land(s, 1);
  assert.ok(p.shield);
  next(s);
  next(s, "skip");
  s.tick = 3;
  land(s, 1);
  assert.equal(p.shield, false);
  next(s);
  next(s, "takeWhite");
  assert.deepEqual(s.lots[1], { owner: 0, grey: false, level: 1 });
  assert.equal(p.cash, 3200);
});
test("付租前可连续变卖，付清后可筹款再收购，站点仅能在缺钱偿债时出售", () => {
  const s = fixture(),
    [p, owner] = s.players;
  p.cash = 0;
  p.power = 1;
  s.lots = {
    1: { owner: 1, level: 2, grey: false },
    3: { owner: 0, level: 1, grey: true },
    5: { owner: 0, level: 1, grey: false },
    6: { owner: 0, level: 1 },
    7: { owner: 0, level: 1, grey: false },
  };
  land(s, 1);
  next(s);
  assert.equal(s.prompt.sum, 120);
  assert.equal(step(s, "confirm", 0), false);
  assert.equal(step(s, "sell:1", 0), false);
  assert.equal(saleLots(s).length, 4);
  next(s, "sell:3");
  assert.equal(step(s, "sell:6", 0), false);
  next(s, "sell:5");
  assert.equal(p.cash, 300);
  assert.equal(owner.cash, 3500);
  next(s, "confirm");
  assert.equal(p.cash, 180);
  next(s);
  assert.equal(s.prompt.op, "acquire");
  assert.equal(step(s, "takeGrey", 0), false);
  next(s, "fund");
  assert.equal(step(s, "sell:6", 0), false);
  next(s, "sell:7");
  next(s, "confirm");
  next(s, "takeGrey");
  assert.deepEqual(s.lots[1], { owner: 0, level: 1, grey: true });
  assert.equal(owner.cash, 3920);
  assert.equal(p.cash, 380);
});
test("凑够后超时只扣款，主动筹款超时不再卖房", () => {
  const s = pending(80);
  next(s, "sell:1");
  next(s, null, 60000);
  assert.equal(s.players[0].cash, 20);
  assert.ok(s.lots[13]);
  s.prompt = { op: "debt", who: 0, id: 3, funding: true, sum: 0, until: 61000 };
  next(s, "sell:13", 61000);
  assert.ok(s.lots[13]);
  assert.equal(s.prompt.op, "acquire");
});
test("灰产相对权力的上下限各自独立，白产在100点封顶", () => {
  for (const [diff, high, low] of [
    [20, 112, 88],
    [60, 136, 64],
    [83, 149.8, 50.2],
    [84, 150.4, 50],
    [100, 160, 50],
    [208, 224.8, 50],
    [209, 225, 50],
    [210, 225, 50],
  ]) {
    assert.equal(multiplier(true, 40 + diff, 40), high);
    assert.equal(multiplier(true, 40, 40 + diff), low);
  }
  assert.equal(multiplier(false, 99, 0), 119.8);
  assert.equal(multiplier(false, 100, 300), 120);
});
for (const [id, dest, key, cost, fee, code] of [
  [6, 18, "train", 600, 150, "J34"],
  [12, 60, "fly:60", 800, 250, "J33"],
]) {
  test(map[id].name + "无主时不买不能用，买入即用，抵达无主站不再开放购买", () => {
    const s = fixture(),
      p = s.players[0];
    land(s, id);
    next(s, "skip");
    assert.equal(step(s, key), false);
    assert.equal(s.prompt, null);
    assert.equal(p.cash, 3500);
    land(s, id);
    next(s, "station");
    assert.equal(quote(s, id, s.players[1]), null);
    next(s, key);
    next(s);
    assert.equal(p.cash, 3500 - cost);
    assert.equal(p.pos, dest);
    assert.equal(s.prompt, null);
    assert.equal(s.queue.length, 0);
    assert.equal(step(s, "station"), false);
    assert.equal(s.lots[dest], undefined);
  });
  test(map[id].name + "停留也付费，出发不重复扣，目的地另收一次，不可连乘", () => {
    const s = fixture(),
      [p, b, c] = s.players;
    s.lots[id] = { owner: 1, level: 1 };
    s.lots[dest] = { owner: 2, level: 1 };
    p.power = 999;
    for (const k of ["skip", key]) {
      land(s, id);
      assert.equal(step(s, k), false);
      next(s);
      next(s);
      const cash = p.cash;
      assert.equal(choices(s).find((x) => x.key === key).cost, 0);
      assert.match(choices(s).find((x) => x.key === key).label, new RegExp("到站付 " + fee));
      next(s, k);
      assert.equal(p.cash, cash);
    }
    next(s);
    next(s);
    assert.deepEqual([p.cash, b.cash, c.cash], [3500 - 3 * fee, 3500 + 2 * fee, 3500 + fee]);
    assert.equal(s.prompt, null);
    assert.equal(s.queue.length, 0);
  });
  test(map[id].name + "机会卡抵达不消耗免租，下一站消耗一次，正常落地再收费", () => {
    const s = fixture(),
      p = s.players[0];
    s.lots[id] = { owner: 1, level: 1 };
    s.lots[dest] = { owner: 1, level: 1 };
    p.shield = true;
    drawCard(s, code);
    next(s);
    assert.equal(p.shield, true);
    next(s);
    assert.equal(stationDue(s, dest, p), 0);
    next(s, key);
    next(s);
    assert.equal(p.shield, false);
    assert.equal(p.cash, 3500);
    assert.equal(stationDue(s, dest, p), fee);
    land(s, id);
    next(s);
    assert.equal(p.cash, 3500 - fee);
  });
  test(map[id].name + "机会卡不赠送无主站使用权，自有站保留免租，命运到站正常收费", () => {
    const s = fixture(),
      p = s.players[0];
    drawCard(s, code);
    next(s);
    assert.equal(s.prompt.op, "station");
    next(s, "skip");
    assert.equal(s.prompt, null);
    s.lots[id] = { owner: 0, level: 1 };
    p.shield = true;
    land(s, id);
    next(s, "skip");
    assert.equal(p.shield, true);
    p.shield = false;
    s.lots[id].owner = 1;
    s.queue = [{ op: "land", who: 0, id, source: "fate" }];
    next(s);
    next(s);
    assert.equal(p.cash, 3500 - fee);
  });
}
test("交换到他人站点免费，抽卡人决定停留后再判另一位", () => {
  const s = fixture(2);
  s.lots[6] = { owner: 1, level: 1 };
  s.players[1].pos = 6;
  drawCard(s, "J43");
  next(s);
  next(s);
  assert.equal(s.prompt.op, "rail");
  assert.equal(s.players[0].cash, 3500);
  next(s, "skip");
  assert.equal(s.queue[0].who, 1);
});
test("交通清算中断续玩只扣一次，付清才可出发，破产后跳过出发", () => {
  const s = fixture();
  s.players[0].cash = 0;
  s.lots[6] = { owner: 1, level: 1 };
  s.lots[12] = { owner: 0, level: 1 };
  land(s, 6);
  next(s);
  assert.equal(s.prompt.op, "debt");
  const copy = JSON.parse(JSON.stringify(s));
  next(copy, "sell:12");
  next(copy, "confirm");
  next(copy);
  assert.equal(copy.prompt.op, "rail");
  assert.equal(copy.players[0].cash, 250);
  assert.equal(copy.players[1].cash, 3650);
  next(s, "quit");
  next(s);
  assert.equal(s.players[0].out, true);
  assert.equal(s.prompt, null);
});
test("电脑权衡沿线风险和到站过路费，避免因乘车被迫变卖", () => {
  const s = fixture();
  s.players[0].cash = 100;
  s.lots[6] = { owner: 0, level: 1 };
  s.lots[18] = { owner: 1, level: 1 };
  for (const id of [11, 13, 17]) s.lots[id] = { owner: 1, level: 4, grey: false };
  land(s, 6);
  assert.equal(decide(s), "skip");
  s.players[0].cash = 1200;
  assert.equal(decide(s), "train");
});
test("长局可在任一步保存续玩，随机结果一致，出局玩家不持有产业", () => {
  for (const n of [2, 3, 4]) {
    const s = create(n, 12345, []);
    let copy = structuredClone(s);
    for (let i = 0; i < 2000 && s.winner === null; i++) {
      const k = s.prompt ? decide(s) : null;
      next(s, k);
      next(copy, k);
      assert.ok(s.players.every((p) => p.cash >= 0 && p.pos >= 0 && p.pos < map.length && p.power >= 0));
      assert.ok(Object.values(s.lots).every((a) => !s.players[a.owner].out));
      if (i % 19 === 0) {
        copy = JSON.parse(JSON.stringify(copy));
        assert.deepEqual(s, copy);
      }
      if (s.prompt) assert.ok(choices(s).some((x) => !x.disabled));
    }

    assert.deepEqual(s, copy);
  }
});

test("各人数使用独立起点，起点独立于收入格，出生不结算", () => {
  for (const group of [
    [0, 36],
    [0, 24, 48],
    [0, 14, 36, 50],
  ]) {
    const s = create(group.length, 7, []);
    assert.deepEqual(
      s.players.map((p) => p.home),
      group,
    );
    assert.deepEqual(
      s.players.map((p) => p.pos),
      group,
    );
    assert.ok(s.players.every((p) => p.cash === 3500 && p.power === 0));
    assert.equal(s.prompt.op, "roll");
  }
  assert.equal(map.length, 72);
  for (const [type, count] of Object.entries({
    income: 6,
    rail: 4,
    air: 2,
    lot: 47,
    good: 6,
    fate: 3,
    jail: 3,
    road: 1,
  })) {
    assert.equal(map.filter((t) => t.kind === type).length, count);
  }
  const lots = map.filter((t) => t.kind === "lot");
  assert.equal(new Set(lots.map((t) => t.name)).size, 47);
  assert.ok(lots.every((t) => t.name && t.price > 0));
});
test("各出生点首掷直接落在普通地产的概率均不低于三分之二", () => {
  for (const n of [2, 3, 4]) {
    for (const { home } of create(n, 42).players) {
      let count = 0;
      for (let a = 1; a <= 6; a++) {
        for (let b = 1; b <= 6; b++) {
          if (map[(home + a + b) % map.length].kind === "lot") count++;
        }
      }
      assert.ok(count >= 24, n + "人局起点 " + home);
    }
  }
});
test("新增的五块地均位于连续地产中，支持购买、升级、收租和收购", () => {
  for (const id of [8, 20, 32, 44, 56]) {
    for (const i of [id - 1, id, id + 1]) assert.equal(map[i].kind, "lot");
    const s = fixture(2);
    land(s, id);
    next(s, "white");
    assert.equal(s.players[0].cash, 3200);
    land(s, id);
    next(s, "up");
    assert.equal(s.players[0].cash, 3050);
    s.players[1].pos = id;
    s.queue = [{ op: "land", who: 1, id }];
    next(s);
    next(s);
    assert.equal(s.players[0].cash, 3230);
    next(s);
    next(s, "takeGrey");
    assert.deepEqual(s.lots[id], { owner: 1, level: 1, grey: true });
  }
});
test("二号过自己的起点先领奖后落地，路过一号起点不发奖", () => {
  const s = fixture(2),
    p = s.players[1];
  s.turn = 1;
  p.pos = 34;
  s.queue = [{ op: "walk", who: 1, steps: 3 }];
  next(s);
  next(s);
  assert.deepEqual(s.prompt, { op: "income", who: 1, id: 36, bonus: true });
  next(s, "cash");
  assert.equal(p.cash, 4800);
  next(s);
  assert.equal(s.prompt.op, "buy");
  assert.equal(s.prompt.id, 37);
  for (const steps of [2, 3]) {
    p.pos = 70;
    s.prompt = null;
    s.queue = [{ op: "walk", who: 1, steps }];
    next(s);
    next(s);
    assert.equal(s.prompt.op, "buy");
    assert.ok(!s.prompt.bonus);
  }
});
test("电脑收购筹款后按计划完成交易，不会套用买入前的现金储备放弃", () => {
  const s = fixture(2);
  s.players[0].cash = 400;
  s.players[0].power = 50;
  s.lots[1] = { owner: 0, level: 4, grey: false };
  s.lots[3] = { owner: 1, level: 1, grey: true };
  s.prompt = { op: "acquire", id: 3, who: 0 };
  for (const k of ["fund", "sell:1", "confirm", "takeGrey"]) {
    assert.equal(decide(s), k);
    next(s, k);
  }
  assert.equal(s.players[0].cash, 250);
  assert.equal(s.lots[3].owner, 0);
});

function drawCard(s, code, id = code[0] === "J" ? 2 : 26) {
  const pool = code[0] === "J" ? "good" : "fate";
  s.decks[pool] = [Number(code.slice(1)) - 1];
  land(s, id);
  assert.equal(s.fx.code, code);
  assert.ok(s.fx.result, code);
  return s.fx;
}
test("每个牌池独立无放回抽取，每张牌在空资产及多资产环境下均可重放", () => {
  for (const pool of ["good", "fate"]) {
    const s = fixture(4),
      id = pool === "good" ? 2 : 26;
    const seen = new Set();
    for (let i = 0; i < 50; i++) {
      const t = fixture(4);
      t.decks = s.decks;
      land(t, id);
      seen.add(t.fx.code);
      assert.ok(t.fx.result);
      assert.equal(t.decks[pool].length, 49 - i);
      assert.equal(t.decks[pool === "good" ? "fate" : "good"].length, 0);
      const a = fixture(4);
      a.players[0].power = 130;
      a.players[1].power = 150;
      a.players[2].out = true;
      a.lots = {
        1: { owner: 0, level: 2, grey: true },
        3: { owner: 0, level: 3, grey: true },
        5: { owner: 0, level: 1, grey: true },
        7: { owner: 0, level: 4, grey: false },
        6: { owner: 0, level: 1 },
        12: { owner: 0, level: 1 },
        18: { owner: 1, level: 1 },
        9: { owner: 1, level: 1, grey: true },
      };
      const b = structuredClone(a);
      drawCard(a, t.fx.code);
      drawCard(b, t.fx.code);
      assert.deepEqual(a, b);
      assert.equal(a.players[2].cash, 3500);
      assert.equal(a.players[2].power, 0);
      assert.ok(
        a.players.every((x) => Number.isSafeInteger(x.cash) && Number.isSafeInteger(x.power) && x.power >= 0),
      );
      assert.ok(Object.values(a.lots).every((x) => x.level >= 1 && x.level <= 4));
      assert.equal(a.lots[6].level, 1);
      assert.equal(a.lots[12].level, 1);
    }
    assert.equal(seen.size, 50);
    land(s, id);
    assert.equal(s.decks[pool].length, 49);
  }
});
test("旧局只重洗历史牌堆，不重置资产、现金、对局进度", () => {
  const s = fixture();
  delete s.deckEdition;
  s.decks = { good: [3, 4], fate: [1, 2] };
  s.lots[1] = { owner: 0, level: 2, grey: true };
  s.players[0].cash = 789;
  s.round = 29;
  land(s, 2);
  assert.equal(s.decks.good.length, 49);
  assert.equal(s.decks.fate.length, 0);
  assert.equal(s.round, 29);
  assert.equal(s.lots[1].owner, 0);
  assert.ok(s.players[0].cash >= 789);
});
test("城市判定按地块归属分组，不把站点或他人产业算进来", () => {
  const s = fixture();
  s.lots = {
    1: { owner: 0, level: 2 },
    3: { owner: 0, level: 3 },
    5: { owner: 0, level: 4 },
    6: { owner: 0, level: 1 },
    7: { owner: 1, level: 2 },
    13: { owner: 0, level: 1 },
    25: { owner: 0, level: 4 },
  };
  assert.deepEqual(drawCard(s, "J05").cityIds, [0]);
  assert.equal(s.players[0].cash, 3650);
  assert.deepEqual(drawCard(s, "J06").cityIds, [0, 1, 2]);
  assert.equal(s.players[0].cash, 3830);
  assert.deepEqual(drawCard(s, "J24").sites, [1]);
  assert.equal(s.lots[1].level, 3);
  assert.deepEqual(drawCard(s, "J42").cityIds, [0]);
  assert.equal(s.players[0].cash, 4130);
  assert.deepEqual(drawCard(s, "M05").cityIds, [1, 2]);
  assert.equal(s.queue[0].sum, 80);
  next(s);
  delete s.lots[25];
  const fx = drawCard(s, "M26");
  assert.deepEqual(fx.cityIds, [0]);
  assert.deepEqual(fx.sites, [1, 3, 5]);
  assert.deepEqual(
    [1, 3, 5, 6, 7, 13].map((id) => s.lots[id].level),
    [2, 2, 3, 1, 2, 1],
  );
  assert.match(fx.result, /林州/);
});
test("赠地不覆盖已有资产，赠产给严格更高者并保留灰产性质", () => {
  const s = fixture();
  const a = drawCard(s, "J26").sites[0],
    b = drawCard(s, "J27").sites[0];
  assert.notEqual(a, b);
  assert.ok(map[a].price <= 200 && map[b].price <= 300);
  assert.deepEqual(s.lots[a], { owner: 0, level: 1, grey: false });
  assert.deepEqual(s.lots[b], { owner: 0, level: 1, grey: true });
  assert.match(drawCard(s, "M48").result, /没有权力严格更高/);
  s.players[2].power = 1;
  s.players[2].jail = 2;
  drawCard(s, "M48");
  assert.deepEqual(s.lots[b], { owner: 2, level: 1, grey: true });
});
test("同格不换位，传送到个人起点不另领奖，入狱判定停两回合", () => {
  const s = fixture(2);
  s.players[1].pos = 2;
  assert.match(drawCard(s, "J43").result, /不交换/);
  assert.equal(s.queue.length, 0);
  s.players[0].home = 4;
  drawCard(s, "J32");
  next(s);
  assert.equal(s.prompt.op, "income");
  assert.ok(!s.prompt.bonus);
  next(s, "cash");
  assert.equal(s.players[0].cash, 3500 + map[4].cash);
  for (const code of ["M36", "M37", "M38"]) {
    const t = fixture();
    t.players[0].power = 80;
    t.lots[1] = { level: 1, grey: true, owner: 0 };
    drawCard(t, code);
    next(t);
    assert.equal(t.players[0].pos, 46);
    assert.equal(t.players[0].jail, 2);
  }
});
test("发放前统计最低现金、百分比四舍五入、支付不足走清算", () => {
  const s = fixture();
  const [a, b] = s.players;
  b.cash = 3400;
  drawCard(s, "J50");
  assert.equal(a.cash, 3600);
  assert.equal(b.cash, 3700);
  a.power = 85;
  assert.match(drawCard(s, "M12").result, /85 → 59/);
  a.shield = true;
  assert.match(drawCard(s, "M39").result, /失去免租/);
  a.cash = 30;
  s.lots[1] = { owner: 0, level: 4, grey: true };
  b.power = 60;
  drawCard(s, "M46");
  assert.match(s.fx.result, /应付 200 万/);
  next(s);
  assert.equal(s.prompt.op, "debt");
  next(s, "sell:1");
  next(s, "confirm");
  assert.equal(b.cash, 3900);
  assert.equal(a.cash, 180);
});

test("周转、创业与临危补助按抽卡前现金和普通产业数量判定", () => {
  for (const [cash, expected] of [
    [0, 500],
    [500, 1000],
    [999, 1000],
    [1000, 1000],
    [1300, 1300],
  ]) {
    const s = fixture();
    s.players[0].cash = cash;
    drawCard(s, "J18");
    assert.equal(s.players[0].power, cash < 1000 ? 30 : 0);
    drawCard(s, "J03");
    assert.equal(s.players[0].cash, expected);
  }
  const s = fixture();
  s.lots[6] = { owner: 0, level: 1 };
  for (let count = 0; count <= 4; count++) {
    const before = s.players[0].cash;
    drawCard(s, "J04");
    assert.equal(s.players[0].cash - before, count === 0 ? 500 : count <= 3 ? 200 : 0);
    s.lots[2 * count + 1] = { owner: 0, level: 1, grey: true };
  }
});

test("破格提拔和履职不力只比较在场玩家，区分并列与单独领先", () => {
  const s = fixture();
  const [a, b, c] = s.players;
  c.out = true;
  c.power = 1000;
  for (const [power, other, after] of [
    [0, 0, 30],
    [29, 100, 30],
    [30, 100, 50],
    [60, 61, 61],
    [60, 60, 60],
    [62, 60, 62],
  ]) {
    a.power = power;
    b.power = other;
    drawCard(s, "J12");
    assert.equal(a.power, after);
  }
  a.power = b.power = 100;
  drawCard(s, "M15");
  assert.equal(a.power, 100);
  b.power = 99;
  drawCard(s, "M15");
  assert.equal(a.power, 85);
  s.lots[1] = { owner: 0, level: 4, grey: true };
  a.power = 100;
  drawCard(s, "M15");
  assert.equal(a.power, 100);
});

test("全面竣工不计交通设施，三处满级和全部满级奖励不叠加", () => {
  const s = fixture();
  s.lots[6] = { owner: 0, level: 1 };
  for (const id of [1, 3, 5, 7]) s.lots[id] = { owner: 0, level: id <= 3 ? 4 : 3, grey: id === 1 };
  for (const [id, gain] of [
    [1, 0],
    [5, 300],
    [7, 600],
  ]) {
    s.lots[id].level = 4;
    const before = s.players[0].cash;
    drawCard(s, "J30");
    assert.equal(s.players[0].cash - before, gain);
  }
});

test("按比例扣权遵循门槛、四舍五入和单次上限", () => {
  const s = fixture(),
    p = s.players[0];
  for (const [before, m12, m13] of [
    [0, 0, 0],
    [85, 26, 0],
    [100, 30, 0],
    [101, 30, 1],
    [200, 60, 50],
    [260, 60, 80],
    [4000, 60, 80],
  ]) {
    for (const [code, loss] of [
      ["M12", m12],
      ["M13", m13],
    ]) {
      p.power = before;
      drawCard(s, code);
      assert.equal(p.power, before - loss);
    }
  }
});

test("保密失误只执行一项，权力最低为零", () => {
  const s = fixture(),
    p = s.players[0];
  p.shield = true;
  p.power = 10;
  for (const expected of [10, 2, 0]) {
    drawCard(s, "M39");
    assert.equal(p.shield, false);
    assert.equal(p.power, expected);
  }
});

test("六市各有一格普通收入，二选一数值与实际发放一致", () => {
  const incomes = map.filter((t) => t.kind === "income");
  assert.deepEqual(
    incomes.map((t) => t.d),
    [0, 1, 2, 3, 4, 5],
  );
  for (const [i, t] of incomes.entries()) {
    const distance = (incomes[(i + 1) % 6].id - t.id + 72) % 72;
    assert.ok(distance >= 10 && distance <= 14);
    for (const key of ["cash", "power"]) {
      const s = fixture();
      land(s, t.id);
      assert.deepEqual(
        choices(s).map((c) => c.label),
        ["领取 1100 万", "增加 45 权力"],
      );
      next(s, key);
      const p = s.players[0];
      assert.deepEqual([p.cash, p.power], key === "cash" ? [4600, 0] : [3500, 45]);
    }
  }
  for (const id of [0, 10, 24, 36, 48, 58]) {
    assert.equal(map[id].price, 300);
    const s = fixture();
    land(s, id);
    next(s, "grey");
    assert.equal(s.lots[id].owner, 0);
  }
});
test("起点与地产重合时先领奖再交租，起点与收入重合时不重复发奖", () => {
  const s = fixture(4);
  s.players[0].pos = 70;
  s.players[0].cash = 0;
  s.lots[0] = { owner: 1, level: 1, grey: false };
  s.queue = [{ op: "walk", who: 0, steps: 2 }];
  next(s);
  next(s);
  assert.equal(s.players[0].cash, 800);
  next(s, "cash");
  next(s);
  next(s);
  next(s);
  assert.equal(s.prompt.op, "acquire");
  assert.equal(s.players[0].cash, 1180);
  assert.equal(s.players[1].cash, 3620);
  const t = fixture(4);
  t.turn = 1;
  t.players[1].pos = 11;
  t.queue = [{ op: "walk", who: 1, steps: 3 }];
  next(t);
  next(t);
  next(t, "power");
  next(t);
  assert.deepEqual([t.players[1].cash, t.players[1].power], [4300, 40]);
  assert.equal(t.prompt.op, "roll");
  assert.equal(t.prompt.who, 2);
});
test("电脑按现金、资产、权差和座位风格比较收入选项，区分起点奖励", () => {
  const s = fixture(4);
  land(s, 4);
  const p = s.players[0];
  assert.equal(decide(s), "cash");
  s.players[1].power = 90;
  assert.equal(decide(s), "power");
  p.cash = 100;
  assert.equal(decide(s), "cash");
  p.cash = 3500;
  s.players[1].power = 0;
  s.prompt = { op: "income", bonus: true, who: 0, id: 0 };
  assert.equal(decide(s), "power");
  s.prompt = { op: "income", who: 2, id: 4 };
  s.players[2].pos = 4;
  assert.equal(decide(s), "power");
  s.prompt.who = 0;
  for (const id of [1, 3, 5]) s.lots[id] = { owner: 0, level: 1, grey: true };
  assert.equal(decide(s), "power");
});

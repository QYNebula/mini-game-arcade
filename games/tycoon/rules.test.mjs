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
  s.decks.good = [0];
  land(s, 2);
  assert.deepEqual([a.pos, b.pos, b.jail], [22, 2, 0]);
  next(s);
  assert.equal(a.jail, 2);
  s.decks.good = [4];
  next(s);
  assert.equal(b.power, 15);
  next(s);
  assert.deepEqual(s.prompt, { op: "roll", who: 1 });
});
test("交换后先让主动方选收入，再处理被动方抽卡", () => {
  const s = fixture(2);
  s.players[1].pos = 4;
  s.decks.good = [0];
  land(s, 2);
  next(s);
  assert.equal(s.prompt.op, "income");
  assert.equal(s.queue[0].who, 1);
  next(s, "cash");
  s.decks.good = [5];
  next(s);
  assert.deepEqual(
    s.players.map((p) => p.cash),
    [4000, 3600],
  );
});
test("高铁跨起点领一次，飞机跨起点不领，不连续乘车", () => {
  const s = fixture();
  land(s, 66);
  next(s, "skip");
  next(s, "train");
  next(s);
  assert.equal(s.players[0].pos, 6);
  next(s, "cash");
  assert.equal(s.players[0].cash, 4650);
  assert.equal(s.queue.length, 0);
  land(s, 60);
  next(s, "skip");
  next(s, "fly:12");
  assert.equal(s.players[0].cash, 4400);
  assert.equal(s.queue.length, 0);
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
  assert.equal(multiplier(false, 15, 200), 107.5);
  assert.equal(multiplier(false, 250, 10), 150);
  assert.equal(multiplier(true, 5, 500), 25);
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
      assert.equal(quote(s, 1, guest), power > 41 ? 300 : null);
      assert.equal(s.queue.length, power > 41 ? 1 : 0);
    }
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
test("站点购入后免费出行，其他玩家出发才付票款，不能收购", () => {
  for (const [id, key, cost, price] of [
    [6, "train", 600, 150],
    [12, "fly:60", 800, 250],
  ]) {
    const s = fixture(),
      [p, b] = s.players;
    land(s, id);
    next(s, "station");
    next(s, key);
    assert.equal(p.cash, 3500 - cost);
    b.power = 500;
    assert.equal(quote(s, id, b), null);
    b.pos = id;
    s.queue = [{ op: "land", who: 1, id }];
    next(s);
    next(s, "skip");
    assert.equal(b.cash, 3500);
    s.queue = [{ op: "land", who: 1, id }];
    next(s);
    next(s, key);
    assert.equal(b.cash, 3500 - price);
    assert.equal(p.cash, 3500 - cost + price);
    assert.equal(s.queue.length, 0);
  }
});
test("卡牌展示实际对象、权力变化、未触发原因和支付对象", () => {
  const s = fixture(),
    [a, b, c] = s.players;
  s.decks.fate = [11];
  land(s, 8);
  assert.match(s.fx.result, /未达 80/);
  a.power = 85;
  s.decks.fate = [11];
  land(s, 8);
  assert.match(s.fx.result, /85.*55/);
  s.lots[1] = { owner: 1, grey: true, level: 1 };
  s.lots[3] = { owner: 2, grey: false, level: 2 };
  s.decks.fate = [10];
  land(s, 8);
  assert.ok(s.fx.result.includes(b.name + "应付 80 万 给" + a.name));
  next(s);
  assert.equal(b.cash, 3420);
  assert.equal(a.cash, 3580);
  s.decks.good = [8];
  land(s, 2);
  assert.equal(c.power, 15);
  s.decks.good = [7];
  land(s, 2);
  assert.match(s.fx.result, /没有白产/);
  s.lots[3].owner = 0;
  s.decks.good = [7];
  land(s, 2);
  assert.equal(a.cash, 3610);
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

test("各人数使用独立起点，所有起点都是收入格，出生不结算", () => {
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
    assert.ok(s.players.every((p) => p.cash === 3500 && p.power === 0 && map[p.home].kind === "income"));
    assert.equal(s.prompt.op, "roll");
  }
  assert.equal(map.length, 72);
  for (const [type, count] of Object.entries({ income: 12, rail: 4, air: 2, lot: 36, good: 10, fate: 4 })) {
    assert.equal(map.filter((t) => t.kind === type).length, count);
  }
  assert.ok(map.filter((t) => t.kind === "lot").every((t) => t.id % 2 === 1));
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
    assert.equal(s.prompt.op, steps === 2 ? "income" : "buy");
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

import test from "node:test";
import { strict as assert } from "node:assert";
import { create, step, map, choices, quote, rent, toll, operation, protection } from "./rules.mjs";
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
  b.cash = 2000;
  s.decks.good = [0];
  land(s, 2);
  assert.deepEqual([a.pos, b.pos, b.jail], [22, 2, 0]);
  next(s);
  assert.equal(a.jail, 2);
  s.decks.good = [5];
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
  s.decks.good = [6];
  next(s);
  assert.deepEqual(
    s.players.map((p) => p.cash),
    [1700, 1600],
  );
});
test("高铁跨起点领一次，飞机跨起点不领，不连续乘车", () => {
  const s = fixture();
  land(s, 66);
  next(s, "train");
  next(s);
  assert.equal(s.players[0].pos, 6);
  next(s, "cash");
  assert.equal(s.players[0].cash, 1770);
  assert.equal(s.queue.length, 0);
  land(s, 60);
  next(s, "fly:12");
  assert.equal(s.players[0].cash, 1690);
  assert.equal(s.queue.length, 0);
});
test("刚好抵达起点只领一次，权力封顶", () => {
  const s = fixture();
  s.players[0].pos = 68;
  s.players[0].power = 90;
  s.queue = [{ op: "walk", who: 0, steps: 4 }];
  next(s);
  next(s);
  next(s, "power");
  next(s);
  assert.equal(s.players[0].power, 100);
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
  assert.equal(s.players[0].cash, 50);
  const t = pending();
  next(t, "sell:1", 59000);
  assert.equal(t.prompt.until, 60000);
  next(t, null, 60000);
  assert.equal(t.players[0].cash, 140);
  assert.equal(t.players[1].cash, 1700);
});
test("过期按价值低到高卖，认输和资不抵债立即结算", () => {
  const s = pending(80);
  next(s, "sell:13", 60001);
  assert.ok(s.lots[13]);
  assert.equal(s.players[0].cash, 10);
  const t = pending();
  next(t, "quit");
  assert.equal(t.winner, 1);
  assert.equal(t.players[1].cash, 1700);
  const u = pending(400);
  next(u, "auto");
  assert.equal(u.winner, 1);
  assert.equal(u.players[1].cash, 1840);
  assert.equal(step(u, null), false);
});
test("白产固定收费，灰产按保障等级和权力差结算", () => {
  const s = fixture(),
    [guest, owner] = s.players;
  const a = (s.lots[13] = { owner: 1, level: 4, grey: false });
  const all = () => [1, 2, 3, 4].map((level) => rent(13, { ...a, level }));
  assert.deepEqual(all(), [250, 550, 875, 1250]);
  guest.power = 100;
  assert.equal(toll(s, 13, guest).sum, 1250);
  a.grey = true;
  assert.deepEqual(all(), [325, 675, 1050, 1500]);
  for (const [power, level] of [
    [0, 0],
    [9, 0],
    [10, 1],
    [24, 1],
    [25, 2],
    [39, 2],
    [40, 3],
    [59, 3],
    [60, 4],
    [100, 4],
    [8, 0],
    [65, 4],
  ]) {
    owner.power = power;
    assert.equal(operation(s, 13).level, level);
    assert.equal(a.level, 4);
  }
  owner.power = 60;
  for (const [power, sum] of [
    [40, 1800],
    [41, 1500],
    [60, 1500],
    [79, 1500],
    [80, 750],
    [99, 750],
    [100, 0],
  ]) {
    guest.power = power;
    assert.equal(toll(s, 13, guest).sum, sum);
  }
  owner.power = 10;
  guest.power = 30;
  assert.equal(toll(s, 13, guest).sum, 163);
});
test("免租不消耗待遇，可以收购停业灰产，收购按原等级且不耗权力", () => {
  for (const [ownerPower, power, freeze] of [
    [0, 25, 0],
    [45, 85, 0],
    [60, 0, 1],
  ]) {
    const s = fixture(),
      [guest, owner] = s.players;
    guest.shield = true;
    guest.power = power;
    guest.cash = 5000;
    owner.power = ownerPower;
    s.freeze = freeze;
    const a = (s.lots[1] = { owner: 1, level: 4, grey: true });
    const cost = quote(1, a, power - ownerPower).cost;
    land(s, 1);
    assert.equal(s.fx.kind, "rent");
    assert.equal(s.queue[0].op, "acquire");
    next(s);
    assert.equal(choices(s)[0].cost, cost);
    next(s, "take");
    assert.equal(guest.shield, true);
    assert.equal(guest.power, power);
    assert.equal(guest.cash, 5000 - cost);
    assert.equal(owner.cash, 1500 + cost);
    assert.equal(a.owner, 0);
    assert.equal(a.level, 4);
    s.tick++;
    assert.equal(operation(s, 1).level, protection(power));
  }
  assert.equal(quote(1, { level: 1, grey: false }, -20).pct, 0);
});
test("灰产建设权力只作门槛，免费升级也要满足", () => {
  const s = fixture(),
    p = s.players[0];
  for (const [i, n] of [10, 25, 40, 60].entries()) {
    land(s, 1);
    p.power = n - 1;
    const key = i ? "up" : "grey";
    assert.equal(step(s, key), false);
    p.power = n;
    next(s, key);
    assert.equal(p.power, n);
    assert.equal(s.lots[1].level, i + 1);
    if (!i) {
      s.decks.good = [1];
      land(s, 2);
      assert.equal(s.lots[1].level, 1);
    }
  }
});
test("地块可逐级变卖，拒绝卖别人产业，超时只卖够清偿的等级", () => {
  const s = pending(300);
  s.lots[13].level = 4;
  s.lots[3] = { owner: 1, level: 4, grey: false };
  assert.equal(step(s, "cut:3", 50000), false);
  assert.equal(step(s, "cut:1", 50000), false);
  next(s, "cut:13", 55000);
  assert.equal(s.players[0].cash, 250);
  assert.equal(s.prompt.until, 60000);
  assert.equal(s.lots[13].level, 3);
  next(s, null, 60000);
  assert.equal(s.lots[1], undefined);
  assert.equal(s.lots[13].level, 3);
  assert.equal(s.players[0].cash, 40);
  const t = pending(350);
  t.lots[13].level = 4;
  next(t, "auto");
  assert.equal(t.lots[13].level, 2);
  assert.equal(t.players[0].cash, 240);
});
test("巡视停业一轮不影响整治资格，整治只扣保障不足的灰产", () => {
  const s = fixture();
  s.players[0].power = 25;
  s.lots = {
    1: { owner: 0, grey: true, level: 2 },
    3: { owner: 0, grey: true, level: 3 },
    5: { owner: 1, grey: true, level: 1 },
    7: { owner: 2, grey: false, level: 2 },
  };
  s.decks.fate = [7];
  land(s, 8);
  assert.equal(operation(s, 1).base, 0);
  s.decks.fate = [10];
  land(s, 8);
  assert.deepEqual(
    Object.values(s.lots).map((a) => a.level),
    [2, 2, 2],
  );
  assert.equal(s.lots[5], undefined);
  s.tick += 3;
  assert.equal(operation(s, 1).base, 405);
});
test("卡牌展示实际对象、权力职务变化、未触发原因和支付对象", () => {
  const s = fixture(),
    [a, b, c] = s.players;
  s.decks.fate = [12];
  land(s, 8);
  assert.match(s.fx.result, /未达 80/);
  a.power = 85;
  s.decks.fate = [12];
  land(s, 8);
  assert.match(s.fx.result, /85.*省长.*55.*副厅长/);
  s.lots[1] = { owner: 1, grey: true, level: 1 };
  s.lots[3] = { owner: 2, grey: false, level: 2 };
  s.decks.fate = [11];
  land(s, 8);
  assert.ok(s.fx.result.includes(b.name + "应付 80 万 给" + a.name));
  next(s);
  assert.equal(b.cash, 1420);
  assert.equal(a.cash, 1580);
  s.decks.good = [9];
  land(s, 2);
  assert.equal(c.power, 15);
  s.decks.good = [8];
  land(s, 2);
  assert.match(s.fx.result, /没有白产/);
  s.lots[3].owner = 0;
  s.decks.good = [8];
  land(s, 2);
  assert.equal(a.cash, 1610);
});
test("不能透支权力买灰产，拒绝非法操作时保持原状态", () => {
  const s = fixture();
  land(s, 1);
  const before = structuredClone(s);
  assert.equal(step(s, "grey"), false);
  assert.deepEqual(s, before);
  next(s, "white");
  land(s, 1);
  next(s, "up");
  assert.equal(s.lots[1].level, 2);
});
test("完整对局可在任一步保存续玩，随机结果一致，出局玩家不持有产业", () => {
  for (const n of [2, 3, 4]) {
    const s = create(n, 12345, []);
    let copy = structuredClone(s);
    for (let i = 0; i < 10000 && s.winner === null; i++) {
      const k = s.prompt ? decide(s) : null;
      next(s, k);
      next(copy, k);
      assert.ok(
        s.players.every(
          (p) => p.cash >= 0 && p.pos >= 0 && p.pos < map.length && p.power >= 0 && p.power <= 100,
        ),
      );
      assert.ok(Object.values(s.lots).every((a) => !s.players[a.owner].out));
      if (i % 19 === 0) {
        copy = JSON.parse(JSON.stringify(copy));
        assert.deepEqual(s, copy);
      }
      if (s.prompt) assert.ok(choices(s).some((x) => !x.disabled));
    }
    assert.notEqual(s.winner, null);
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
    assert.ok(s.players.every((p) => p.cash === 1500 && p.power === 0 && map[p.home].kind === "income"));
    assert.equal(s.prompt.op, "roll");
  }
  assert.equal(map.length, 72);
  for (const [type, count] of Object.entries({ income: 12, rail: 4, air: 2, lot: 36 })) {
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
  assert.equal(p.cash, 1800);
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

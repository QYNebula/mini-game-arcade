import {
  map,
  cities,
  kinds,
  create,
  step,
  choices,
  owned,
  value,
  rent,
  rank,
  worth,
  cards,
  profiles,
  assetCost,
} from "./rules.mjs";
import { decide } from "./bot.mjs";
import { icon, seal, car, special, colors, districts, house, die } from "./art.mjs";
const $ = (id) => document.getElementById(id);
const key = "tycoon";
const names = ["红", "蓝", "黄", "紫"];
const btn = (text, data, cls = "soft") => '<button class="' + cls + '" ' + data + ">" + text + "</button>";
const pair = (x, y) => '<div class="row"><span>' + x + "</span><b>" + y + "</b></div>";
const badge = (p) => '<b style="color:' + colors[p.id] + '">' + p.name + "</b>";
let state = null,
  count = 3,
  human = [true, false, false, false],
  speed = 1,
  paused = false,
  busy = false,
  generation = 0;
let timer,
  sound = false,
  audio,
  saveFailed = false;
const modal = $("modal");
const wait = (n) => new Promise((resolve) => setTimeout(resolve, n));
function beep(f = 560, len = 0.09) {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(),
      g = audio.createGain();
    o.frequency.value = f;
    o.connect(g);
    g.connect(audio.destination);
    g.gain.setValueAtTime(0.042, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + len);
    o.start();
    o.stop(audio.currentTime + len);
  } catch {}
}
function read() {
  const s = arcadeSaves.read(key)?.state;
  if (s?.version !== 1 || !Array.isArray(s.players) || !Array.isArray(s.log)) return null;
  if (s.players.some((p) => !/^([一-龥0-9]+)$/.test(p.name)) || s.log.some((e) => /[<>]/.test(e.text)))
    return null;
  return s;
}
function save() {
  saveFailed = !arcadeSaves.write(key, {
    version: 1,
    summary: state.winner === null ? "第 " + state.round + " 轮 · " + state.players.length + " 人" : "已结束",
    state,
  });
  if (!saveFailed && location.search && location.protocol.startsWith("http"))
    history.replaceState(null, "", location.pathname);
}
function dialog(title, body) {
  $("heading").textContent = title;
  $("content").innerHTML = body;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function reset() {
  generation++;
  clearTimeout(timer);
  busy = paused = false;
  $("airspace").replaceChildren();
  $("board").classList.remove("large");
  zoomLabel();
}
function setup() {
  reset();
  state = null;
  $("feed").hidden = true;
  const saved = read();
  $("round").textContent = "6 城 · 72 格";
  $("desk").innerHTML =
    '<div class="setup-head"><small>本地模式</small><h1>开启新局</h1><div class="dice">' +
    die(5) +
    die(3) +
    '</div></div><div class="pad">' +
    '<div class="row"><b>对局人数</b><span class="caption">含电脑玩家</span></div><div class="segment">' +
    [2, 3, 4].map((n) => btn(n + " 人", 'data-count="' + n + '"', n === count ? "on" : "")).join("") +
    "</div>" +
    human
      .slice(0, count)
      .map(
        (h, i) =>
          '<div class="seat">' +
          car(i) +
          "<b>" +
          names[i] +
          "方</b>" +
          (i
            ? '<select aria-label="' +
              names[i] +
              '方身份" data-seat="' +
              i +
              '"><option value="bot">电脑 · ' +
              profiles[i] +
              '</option><option value="human" ' +
              (h ? "selected" : "") +
              ">本地玩家</option></select>"
            : '<span class="tag" style="margin-left:auto">本地玩家</span>') +
          "</div>",
      )
      .join("") +
    '<p class="note">每人携 1,000 万从林州出发，随机决定先后。经营产业，积累权力，坚持到最后一人。</p>' +
    btn(icon("die") + "开始游戏", "data-new", "primary") +
    (saved && saved.winner === null
      ? btn("继续第 " + saved.round + " 轮 · " + saved.players.length + " 人", "data-resume")
      : "") +
    "</div>";
  board();
}
function start(s) {
  reset();
  state = s;
  save();
  $("feed").hidden = false;
  draw();
  schedule();
}
function coords(i) {
  return i < 14 ? [0, 14 - i] : i < 36 ? [i - 14, 0] : i < 50 ? [22, i - 36] : [72 - i, 14];
}
function xy(i) {
  const [x, y] = coords(i);
  return [((x + 0.5) * 100) / 23, ((y + 0.5) * 100) / 15];
}
function tileBody(t) {
  const a = state?.lots[t.id];
  if (a)
    return house(colors[a.owner], a.level, a.grey) + "<span>" + (a.grey ? "灰" : "白") + a.level + "</span>";
  return (
    (t.kind === "lot" ? house(districts[t.d]) : special(t.kind)) +
    "<span>" +
    (t.kind === "lot" ? t.price : kinds[t.kind]) +
    "</span>"
  );
}
function buildMap() {
  $("seal").innerHTML = seal;
  $("map-title").innerHTML = icon("map") + "汉东省全图";
  $("rules").innerHTML = icon("book") + "玩法";
  $("home").innerHTML = icon("out") + "大厅";
  $("sound").innerHTML = icon("mute") + "音效关";
  $("legend").innerHTML = ["lot", "income", "good", "fate", "rail", "air", "road", "jail"]
    .map(
      (k) =>
        "<span>" +
        (k === "lot" ? house("#bb6c45") : special(k).replace("<svg ", '<svg class="' + k + '" ')) +
        kinds[k] +
        "</span>",
    )
    .join("");
  $("labels").innerHTML = [
    [14, 24],
    [45, 21],
    [80, 23],
    [83, 76],
    [51, 74],
    [15, 75],
  ]
    .map(([x, y], i) => '<span style="left:' + x + "%;top:" + y + '%">' + cities[i] + "市</span>")
    .join("");
  for (const t of map) {
    const [x, y] = coords(t.id);
    const cell = document.createElement("button");
    cell.id = "tile" + t.id;
    cell.className = "tile " + t.kind;
    cell.style.gridArea = y + 1 + "/" + (x + 1);
    cell.title = t.id + " · " + t.name;
    cell.setAttribute("aria-label", cell.title);
    cell.onclick = () => inspect(t);
    $("track").append(cell);
  }
}
function board() {
  for (const t of map) {
    const a = state?.lots[t.id],
      cell = $("tile" + t.id);
    const version = a ? [a.owner, a.grey, a.level].join("-") : "none";
    if (cell.dataset.version !== version) {
      cell.dataset.version = version;
      cell.style.setProperty("--stripe", a ? colors[a.owner] : districts[t.d]);
      cell.classList.toggle("owned", !!a);
      cell.innerHTML = tileBody(t);
    }
    cell.classList.toggle(
      "active",
      state?.players[state.prompt?.who ?? state.order[state.turn]]?.pos === t.id,
    );
  }
  const players = state?.players.filter((p) => !p.out) || [];
  $("cars").innerHTML = players
    .map((p) => {
      const group = players.filter((x) => x.pos === p.pos),
        i = group.indexOf(p);
      let [x, y] = xy(p.pos);
      if (group.length > 1) {
        x += i % 2 ? 1.05 : -1.05;
        y += i > 1 ? 1.45 : -1.45;
      }
      x = Math.max(group.length > 1 ? 1.7 : 2.5, Math.min(group.length > 1 ? 98.3 : 97.5, x));
      y = Math.max(group.length > 1 ? 2.6 : 4.4, Math.min(group.length > 1 ? 98 : 96.7, y));
      return (
        '<div id="car' +
        p.id +
        '" class="car ' +
        (group.length > 1 ? "group" : "") +
        '" style="--c:' +
        colors[p.id] +
        ";left:" +
        x +
        "%;top:" +
        y +
        '%">' +
        car(p.id) +
        "<b>" +
        (p.id + 1) +
        "</b></div>"
      );
    })
    .join("");
}
function inspect(t) {
  const a = state?.lots[t.id];
  const describe = {
    start: "经过或停留可选 300 万或 30 权力。直接传送不领取。",
    income: "停留可选 " + t.cash + " 万或 " + t.cash / 10 + " 权力。",
    jail: "暂停两回合。下次行动时可支付 100 万保释。",
    good: "抽取一张机会卡，立即生效。",
    fate: "抽取一张命运卡，立即判定。",
    air: "支付 80 万飞往其他机场，不领取起点奖励。",
    rail: "支付 30 万前往下一站，途中经过起点可领奖。",
    road: "再掷一枚骰子，向前移动并触发落点。",
  };
  const guests = state?.players.filter((p) => p.pos === t.id && !p.out) || [];
  dialog(
    t.name,
    '<p class="caption">' +
      t.city +
      "市 · 第 " +
      t.id +
      " 格</p>" +
      (t.kind !== "lot"
        ? describe[t.kind]
        : a
          ? pair("所有人", badge(state.players[a.owner])) +
            pair("产业", (a.grey ? "灰产" : "白产") + " · " + a.level + " 级") +
            pair("过路费", rent(t.id, a) + " 万") +
            pair("变卖价值", value(t.id, a) / 2 + " 万")
          : [false, true]
              .map(
                (g) =>
                  pair(g ? "灰产" : "白产", assetCost(t.id, g) + " 万" + (g ? " ＋ 5 权力" : "")) +
                  pair(
                    "各级过路费",
                    [1, 2, 3, 4].map((level) => rent(t.id, { grey: g, level })).join(" / ") + " 万",
                  ),
              )
              .join("")) +
      (guests.length ? "<h3>停留玩家</h3>" + guests.map(badge).join("　") : ""),
  );
}
function playerInfo(p) {
  dialog(
    p.name + " · " + rank(p.power),
    pair("现金", p.cash + " 万") +
      pair("权力", p.power + " / 100") +
      pair("总资产", worth(state, p) + " 万") +
      pair("当前位置", map[p.pos].name) +
      (p.shield ? "下次免租" : "") +
      "<h3>名下产业</h3>" +
      (owned(state, p)
        .map((t) =>
          pair(
            t.name,
            (state.lots[t.id].grey ? "灰" : "白") +
              state.lots[t.id].level +
              " 级 · 租 " +
              rent(t.id, state.lots[t.id]) +
              " 万",
          ),
        )
        .join("") || "暂无产业"),
  );
}
function actionText(q, p) {
  const t = map[q.id ?? p.pos],
    a = state.lots[t.id];
  switch (q.op) {
    case "roll":
      return [p.name + "的回合", t.name + " · 掷两枚骰子前进" + (p.shield ? " · 下次免租" : "")];
    case "income":
      return [q.id ? "领取收入" : "起点奖励", "现金与权力二选一，权力最多 100。"];
    case "buy":
      return [
        t.city + " · " + t.name + "（无主）",
        "一级租金　白产 " +
          rent(t.id, { grey: false, level: 1 }) +
          " 万 / 灰产 " +
          rent(t.id, { grey: true, level: 1 }) +
          " 万",
      ];
    case "upgrade":
      return [
        t.name + " · " + (a.grey ? "灰产" : "白产") + a.level + " 级",
        "升级后租金 " + rent(t.id, { ...a, level: a.level + 1 }) + " 万",
      ];
    case "acquire":
      return [
        t.name + " · " + (a.grey ? "灰产" : "白产") + a.level + " 级",
        "业主 " +
          state.players[a.owner].name +
          " · 权力 " +
          state.players[a.owner].power +
          "<br>" +
          state.log.at(-1).text,
      ];
    case "bail":
      return ["服刑剩余 " + p.jail + " 回合", "保释后可立即掷骰。服刑期间仍收取租金。"];
    case "debt":
      return [
        "待付 " + q.sum + " 万",
        "还差 " + (q.sum - p.cash) + " 万 · " + (p.human ? "<b id='seconds'></b> 后自动变卖" : "电脑清算中"),
      ];
    case "air":
      return ["选择降落机场", "直飞目的地，不领取起点奖励。"];
    case "rail":
      return ["高铁出行", "前往下一站，经过起点可领奖。"];
  }
}
function draw() {
  board();
  const s = state,
    q = s.prompt,
    i = q?.who ?? s.order[s.turn],
    p = s.players[i];
  $("round").textContent =
    "第 " +
    s.round +
    " 轮" +
    (s.tick < s.freeze ? " · 灰产停业" : s.dice.length ? " · " + s.dice.join(" + ") + " 点" : "");
  const latest = s.log.slice(-3).reverse();
  $("latest").innerHTML = latest
    .map((e) => "<div><small>第 " + e.round + " 轮</small>" + e.text + "</div>")
    .join("");
  const players = s.players
    .map(
      (x) =>
        '<button data-player="' +
        x.id +
        '" class="player ' +
        (x.out ? "out" : i === x.id ? "turn" : "") +
        '">' +
        car(x.id) +
        '<div><div class="row">' +
        badge(x) +
        "<small>" +
        (x.out ? "出局" : x.jail ? "服刑 " + x.jail + " 回合" : rank(x.power) + (x.shield ? " · 免租" : "")) +
        "</small></div>" +
        '<div class="balance">' +
        icon("money") +
        x.cash +
        " 万 " +
        icon("bank") +
        x.power +
        '<small style="margin-left:auto">' +
        owned(s, x).length +
        " 产</small></div></div></button>",
    )
    .join("");
  let action;
  if (s.winner !== null) {
    action =
      "<h2>" +
      badge(s.players[s.winner]) +
      ' 获胜</h2><p class="note">其余玩家均已出局。共历经 ' +
      s.round +
      " 轮。</p>" +
      btn("返回准备", "data-menu", "primary");
  } else if (paused) {
    action =
      '<h2>对局已暂停</h2><p class="note">' +
      (saveFailed ? "存档失败，请勿离开。" : "已保存到此浏览器。") +
      "</p>" +
      btn("继续游戏", "data-pause", "primary") +
      btn("返回准备", "data-menu");
  } else if (q) {
    const [title, desc] = actionText(q, p);
    action =
      "<h2>" + title + '</h2><p class="note">' + (q.op !== "roll" ? badge(p) + " · " : "") + desc + "</p>";
    if (q.op === "debt" && p.human) action += '<p class="caption">选择要变卖的产业，每次卖一处。</p>';
    if (q.op === "roll")
      action += '<div class="dice">' + (s.dice.length ? s.dice : [5, 3]).map(die).join("") + "</div>";
    if (p.human) {
      action += choices(s)
        .map((c) =>
          btn(
            (c.key === "roll" ? icon("die") : "") +
              c.label +
              (c.cost ? "<small>" + c.cost + " 万" + (c.pts ? " ＋ " + c.pts + " 权" : "") + "</small>" : ""),
            'data-key="' + c.key + '" data-rev="' + s.revision + '" ' + (c.disabled ? "disabled" : ""),
            c.key === "roll"
              ? "primary"
              : c.key === "skip"
                ? "soft"
                : c.key === "quit"
                  ? "soft danger"
                  : "option",
          ),
        )
        .join("");
    } else action += '<p class="caption">电脑正在行动…</p>';
  } else action = "<h2>" + p.name + ' · 结算中</h2><p class="note">' + latest[0].text + "</p>";
  $("desk").innerHTML =
    '<div class="bar row"><b>本局玩家</b>' +
    btn(speed + "×", "data-speed", "") +
    btn(paused ? "继续" : "暂停", "data-pause " + (busy || s.winner !== null ? "disabled" : ""), "") +
    '</div><div class="players">' +
    players +
    '</div><div class="action">' +
    action +
    "</div>";
  $("toast").textContent = saveFailed ? "本地存档失败，请检查浏览器存储权限" : "";
  countdown();
}
function schedule() {
  clearTimeout(timer);
  if (!state || busy || paused || state.winner !== null) return;
  const q = state.prompt;
  if (q && state.players[q.who].human) return;
  timer = setTimeout(
    () => {
      if (modal.open) {
        schedule();
        return;
      }
      act(q ? decide(state) : null);
    },
    (q ? 740 : 250) / speed,
  );
}
async function animate(fx) {
  if (!fx) return;
  const time = (n) => Math.max(50, n / speed);
  const layer = $("airspace"),
    token = generation;
  const carNode = $("car" + fx.who);
  if (carNode) carNode.style.zIndex = 2;
  if (fx.card) {
    if ($("board").classList.contains("large")) centerBoard(50, 50);
    layer.innerHTML =
      '<div class="event"><small>' +
      kinds[fx.type] +
      "卡 · " +
      state.players[fx.who].name +
      "</small><strong>" +
      fx.card +
      "</strong>" +
      fx.detail +
      "</div>";
    beep(880, 0.18);
    await wait(time(2400));
    if (token !== generation) return;
    layer.replaceChildren();
  }
  if (fx.kind === "roll") {
    const dice = document.querySelector(".action .dice");
    if (dice) {
      for (let j = 0; j < 5; j++) {
        dice.innerHTML = [(j % 6) + 1, ((j * 3 + 1) % 6) + 1].map(die).join("");
        beep(240 + j * 45, 0.05);
        await wait(time(68));
      }
      dice.innerHTML = state.dice.map(die).join("");
      await wait(time(390));
    }
  }
  if (fx.kind === "walk") {
    const n = (fx.to - fx.from + 72) % 72;
    for (let i = 1; i <= n; i++) {
      const [x, y] = xy((fx.from + i) % 72);
      carNode.style.left = x + "%";
      carNode.style.top = y + "%";
      carNode.style.transitionDuration = time(105) + "ms";
      beep(390 + i * 28, 0.045);
      await wait(time(112));
    }
  }
  if (["swap", "rail", "air", "transfer"].includes(fx.kind)) {
    const fly = (el, from, to) => {
      const [x, y] = xy(from),
        [u, v] = xy(to);
      return el.animate(
        [
          { left: x + "%", top: y + "%", transform: "translate(-50%,-50%)" },
          {
            left: (x + u) / 2 + "%",
            top: (y + v) / 2 + (y + v > 100 ? -12 : 12) + "%",
            transform: "translate(-50%,-50%) scale(1.55)",
          },
          { left: u + "%", top: v + "%", transform: "translate(-50%,-50%)" },
        ],
        { duration: time(1150), easing: "ease-in-out", fill: "forwards" },
      );
    };
    let el = carNode;
    if (fx.kind === "swap") fly($("car" + fx.other), fx.to, fx.from);
    if (["air", "rail"].includes(fx.kind)) {
      carNode.hidden = true;
      const [x, y] = xy(fx.from),
        [u, v] = xy(fx.to);
      const bend = y + v > 100 ? -12 : 12;
      const midY = (y + v) / 2 + bend;
      layer.innerHTML =
        '<svg class="route" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M' +
        x +
        " " +
        y +
        " L" +
        (x + u) / 2 +
        " " +
        midY +
        " L" +
        u +
        " " +
        v +
        '"/></svg><div class="float">' +
        special(fx.kind) +
        "</div>";
      el = layer.lastElementChild;
    }
    beep(640, 0.35);
    await fly(el, fx.from, fx.to).finished.catch(() => {});
    layer.replaceChildren();
  }
  if (fx.kind === "build") {
    board();
    beep(720, 0.19);
    await $("tile" + fx.id).animate(
      [{ transform: "scale(.6)" }, { transform: "scale(1.4)" }, { transform: "scale(1)" }],
      time(390),
    ).finished;
  }
}
async function act(k) {
  if (busy || paused || !state) return;
  clearTimeout(timer);
  const token = generation;
  if (!step(state, k)) return schedule();
  save();
  busy = true;
  $("desk")
    .querySelectorAll("[data-key],[data-pause]")
    .forEach((b) => (b.disabled = true));
  try {
    await animate(state.fx);
  } catch (error) {
    $("airspace").replaceChildren();
    console.warn("跳过本次动画", error);
  }
  if (token !== generation) return;
  busy = false;
  draw();
  if ($("board").classList.contains("large") && state.prompt)
    centerBoard(...xy(state.players[state.prompt.who].pos));
  schedule();
}
function countdown() {
  const q = state?.prompt;
  if (q?.op !== "debt" || busy || paused || !state.players[q.who].human) return;
  const n = Math.max(0, Math.ceil((q.until - Date.now()) / 1000));
  if ($("seconds")) $("seconds").textContent = n + " 秒";
  if (!n) {
    if (modal.open) modal.close();
    act("auto");
  }
}
setInterval(countdown, 250);
$("desk").onchange = (e) => {
  if (e.target.hasAttribute("data-seat")) human[Number(e.target.dataset.seat)] = e.target.value === "human";
};
function newGame() {
  start(
    create(
      count,
      crypto.getRandomValues(new Uint32Array(1))[0],
      human.slice(0, count).flatMap((h, i) => (h ? [i] : [])),
    ),
  );
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if ("count" in d) {
    count = Number(d.count);
    setup();
  }
  if ("new" in d) {
    const old = read();
    if (old && old.winner === null)
      dialog(
        "开始新局？",
        "本机第 " + old.round + " 轮的旧对局将被覆盖。" + btn("确认开始", "data-overwrite", "primary"),
      );
    else newGame();
  }
  if ("overwrite" in d) {
    modal.close();
    newGame();
  }
  if ("resume" in d) {
    const s = read();
    if (s) start(s);
  }
  if ("key" in d && state?.revision === Number(d.rev) && !busy) {
    if (d.key === "quit")
      dialog(
        "确认认输？",
        "系统会先清偿债务，剩余资产全部回收。" +
          btn("确定认输", 'data-concede="' + state.revision + '"', "soft danger"),
      );
    else act(d.key);
  }
  if ("concede" in d && Number(d.concede) === state?.revision) {
    modal.close();
    act("quit");
  }
  if ("speed" in d) {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    b.textContent = speed + "×";
    schedule();
  }
  if ("pause" in d && !busy) {
    paused = !paused;
    draw();
    schedule();
  }
  if ("menu" in d) setup();
  if ("player" in d) playerInfo(state.players[d.player]);
});
$("close").onclick = () => modal.close();
$("history").onclick = () =>
  dialog(
    "最近 80 条动态",
    state.log
      .slice()
      .reverse()
      .map((e) => '<div class="entry"><small>第 ' + e.round + " 轮</small>" + e.text + "</div>")
      .join(""),
  );
function centerBoard(x, y) {
  const v = $("view");
  v.scrollTo((v.scrollWidth * x) / 100 - v.clientWidth / 2, (v.scrollHeight * y) / 100 - v.clientHeight / 2);
}
function zoomLabel() {
  $("zoom").innerHTML = icon("zoom") + ($("board").classList.contains("large") ? "全图" : "放大");
}
$("zoom").onclick = () => {
  if ($("board").classList.toggle("large")) {
    const [x, y] = xy(state?.players[state.prompt?.who ?? state.order[state.turn]]?.pos ?? 0);
    centerBoard(x, y);
  }
  zoomLabel();
};
$("sound").onclick = () => {
  sound = !sound;
  $("sound").innerHTML = icon(sound ? "sound" : "mute") + (sound ? "音效开" : "音效关");
  beep();
};
$("home").onclick = () => (location.href = "../../index.html");
$("rules").onclick = () =>
  dialog(
    "玩法手册",
    `
<h3>最后一人获胜</h3>每人从 1,000 万、0 权力出发，沿箭头绕行。两枚骰子相加，两枚骰子点数相同也不加掷。每人依次行动一次为一轮。点格子查详情，点玩家查资产。多人在同一设备上轮流操作。每步在本浏览器自动覆盖保存，暂停后可回到准备页。
<h3>置业和升级</h3>格子数字是白产单价。灰产每级只需六成价格，另耗 5 权力。每次落在自己的产业可升一级，最高四级。白产基础租金为白产单价的 80%，灰产为 120%，每升级翻倍。旗帜及色带代表业主。权力不影响租金，服刑期间照收。
<h3>先付租，再收购</h3>收购款交给原业主，保留性质、等级。价格按当前性质的标准单价 × 等级 × 下表比例计算。每格最多一次交易，玩家不可私下转让。
` +
      pair("买方权力差", "白产 / 灰产 / 耗权") +
      pair("≤ −20", "禁止 / 200% / 0") +
      pair("−19 至 −1", "200% / 150% / 0") +
      pair("相等", "180% / 120% / 0") +
      pair("+1 至 +19", "150% / 100% / 5") +
      pair("≥ +20", "130% / 60% / 10") +
      `
<h3>移动与收入</h3>经过起点可选 300 万或 30 权力，停留只领一次。收入格二选一，10 万对应 1 权力，最高 100。职务仅作展示。高铁 30 万前往下一站，跨起点领奖。飞机 80 万直达其他机场，不领起点奖。两者抵达后不再触发交通。高速免费再掷一枚骰子。直接传送不领奖。
<h3>监狱与交换</h3>入狱暂停两回合，可付 100 万保释并行动。交换时同时移动，立即解除旧刑期，先结算抽卡者再结算对方，入狱重新计两回合。每回合最多结算 16 次落点。
<h3>债务清算</h3>现金不足有 60 秒选择变卖，按当前产业标准总价的一半回收。倒计时包含离线和暂停时间，超时从最便宜的开始卖。仍不足或主动认输即出局。认输也优先偿还，剩余产业清空。仅剩一人立刻结束。
<h3>抽卡即生效</h3>每类卡抽完再洗牌。并列随机，要求权力高低却全员相等时失效。
` +
      Object.entries(cards)
        .map(
          ([k, list]) =>
            "<h3>" +
            kinds[k] +
            "卡</h3>" +
            list.map(([n, t]) => '<div class="entry"><b>' + n + "</b> · " + t + "</div>").join(""),
        )
        .join(""),
  );
buildMap();
const mode = new URLSearchParams(location.search).get("mode");
const saved = read();
if (mode !== "new" && saved && saved.winner === null) start(saved);
else setup();

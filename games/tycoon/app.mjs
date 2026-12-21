import { observedStep } from "./review.mjs?v=3";
import {
  sharing,
  setSharing,
  openReview,
  enqueue,
  reviewLabel,
  flushReviews,
  releaseBuffer,
} from "./review-client.mjs?v=3";
import { network, tabs, lobby, roomMenu } from "./online.mjs?v=13";
import { timing } from "./timing.mjs?v=6";
import {
  startCamera,
  coords,
  prepare,
  sync,
  motion,
  resetCamera,
  focusModels,
  showRegions,
} from "./camera.mjs?v=13";
import { modelIndex } from "./buildings.mjs?v=6";
import {
  map,
  homes,
  cities,
  kinds,
  create,
  choices,
  holdings,
  version,
  station,
  proceeds,
  saleLots,
  stationDue,
  stationRate,
  quote,
  toll,
  worth,
  cards,
  cardCode,
  profiles,
  assetCost,
} from "./rules.mjs?v=13";
import { decide } from "./bot.mjs?v=13";
import { icon, seal, marker, terminal, special, colors, districts, house, die } from "./art.mjs?v=2";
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
  if (s?.version !== version || !Array.isArray(s.players) || !Array.isArray(s.log)) return null;
  if (s.players.some((p) => !/^([一-龥0-9]+)$/.test(p.name)) || s.log.some((e) => /[<>]/.test(e.text)))
    return null;
  return s;
}
function save() {
  if (room) return;
  const snapshot = {
    version,
    summary: state.winner === null ? "第 " + state.round + " 轮 · " + state.players.length + " 人" : "已结束",
    state,
  };
  saveFailed = !arcadeSaves.write(key, snapshot);
  if (saveFailed) {
    releaseBuffer();
    saveFailed = !arcadeSaves.write(key, snapshot);
  }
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
  resetCamera();
  $("view").classList.remove("city-card");
  chooseCity(null);
}
function setup() {
  flushReviews();
  reset();
  state = null;
  document.body.classList.remove("playing");
  $("feed").hidden = true;
  const saved = read();
  $("round").textContent = "6 城 · 72 格";
  $("desk").innerHTML =
    '<div class="setup-head"><small>本地模式</small><h1>开启新局</h1><div class="dice">' +
    die(5) +
    die(3) +
    '</div></div><div class="pad">' +
    tabs() +
    '<div class="row"><b>对局人数</b><span class="caption">含电脑玩家</span></div><div class="segment">' +
    [2, 3, 4].map((n) => btn(n + " 人", 'data-count="' + n + '"', n === count ? "on" : "")).join("") +
    "</div>" +
    human
      .slice(0, count)
      .map(
        (h, i) =>
          '<div class="seat">' +
          marker(i) +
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
    '<p class="note">每人携 3,500 万分区出发，随机决定先后。坚持到最后一人。地图中的建筑为预览，开局后全部开放。</p>' +
    '<label class="caption"><input type="checkbox" data-sharing ' +
    (sharing() ? "checked" : "") +
    "> 分享本局匿名操作供平衡分析，保留 7 天</label>" +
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
  openReview(state);
  document.body.classList.add("playing");
  save();
  $("feed").hidden = false;
  draw();
  startCamera();
  schedule();
}
const preview = Object.fromEntries(
  [1, 5, 9, 15, 19, 25, 31, 35, 39, 45, 49, 53, 57, 61, 67, 71].map((id, i) => [
    id,
    { owner: (i + Math.floor(i / 4)) % 4, level: (i % 4) + 1, grey: i % 8 >= 4 },
  ]),
);
function flatLot(t, a) {
  if (!a) return '<span class="flat-lot"><span>' + t.name + "</span><b>" + t.price + "</b></span>";
  const bars = [1, 2, 3, 4].map((n) => (n <= a.level ? '<i class="filled"></i>' : "<i></i>")).join("");
  return `<span class="flat-lot${a.grey ? " grey" : ""}">
    <span class="levels">${bars}</span>
    <span>${t.name}</span>
    <b><em>${a.owner + 1}</em><span>${a.grey ? "灰" : "白"}</span></b>
  </span>`;
}
function tileBody(t, a) {
  if (a && !station(t.id)) {
    const index = modelIndex(a);
    return (
      '<i class="estate" style="background-position:' +
      ((index % 8) * 100) / 7 +
      "% " +
      (a.owner * 100) / 3 +
      '%"></i><span class="grade">' +
      (a.grey ? "灰" : "白") +
      a.level +
      "</span>" +
      flatLot(t, a)
    );
  }
  return (
    (t.kind === "lot" ? flatLot(t, null) : "") +
    '<div class="face">' +
    (t.kind === "lot" ? house(districts[t.d]) : special(t.kind)) +
    "<span>" +
    (t.kind === "lot" ? t.price : kinds[t.kind]) +
    "</span></div>"
  );
}
// The board, card effects and property dialog all use the same district index.
let chosenCity = null;
function applyCityFocus(ids = [], sites = []) {
  const selected = new Set(ids);
  for (const t of map) {
    const cell = $("tile" + t.id);
    cell.classList.toggle("city-on", selected.has(t.d));
    cell.classList.toggle("city-off", selected.size > 0 && !selected.has(t.d));
    cell.classList.toggle("card-site", sites.includes(t.id));
  }
  for (const button of $("labels").children) {
    const i = +button.dataset.district;
    button.setAttribute("aria-pressed", String(selected.has(i)));
    $("band" + i).classList.toggle("focused", selected.has(i));
  }
  focusModels(selected, sites);
}
function chooseCity(i) {
  chosenCity = i;
  applyCityFocus(i == null ? [] : [i]);
}
function cityMap() {
  const bands = cities.map(() => []);
  const borders = [];
  // SVG coordinates follow the 23-by-15 board, including corners shared by two edges.
  for (const t of map) {
    const [x, y] = coords(t.id);
    const band = bands[t.d];
    if (x === 0 || x === 22)
      band.push("M" + (x === 0 ? 1 : 22) + " " + Math.max(1, y) + "V" + Math.min(y + 1, 14));
    if (y === 0 || y === 14)
      band.push("M" + Math.max(1, x) + " " + (y === 0 ? 1 : 14) + "H" + Math.min(x + 1, 22));
    const prev = map[(t.id + map.length - 1) % map.length];
    if (prev.d !== t.d) {
      const [u, v] = coords(prev.id);
      borders.push(x === u ? "M" + x + " " + Math.max(y, v) + "h1" : "M" + Math.max(x, u) + " " + y + "v1");
    }
  }
  $("board").insertAdjacentHTML(
    "beforeend",
    '<svg class="city-lines" viewBox="0 0 23 15" aria-hidden="true">' +
      bands
        .map(
          (parts, i) => '<path id="band' + i + '" stroke="' + districts[i] + '" d="' + parts.join("") + '"/>',
        )
        .join("") +
      '<path class="divider" d="' +
      borders.join("") +
      '"/></svg>',
  );
  cities.forEach((name, i) => {
    const cells = map.filter((t) => t.d === i);
    const b = document.createElement("button");
    b.dataset.district = i;
    b.dataset.anchor = cells[Math.floor((cells.length - 1) / 2)].id;
    b.style.setProperty("--district", districts[i]);
    b.innerHTML = name + "<span>市</span>";
    b.setAttribute("aria-label", name + "市");
    b.title = name + "市 · " + cells[0].id + "–" + cells.at(-1).id + " 格";
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => {
      if (seller() == null && !$("view").classList.contains("city-card"))
        chooseCity(chosenCity === i ? null : i);
    };
    $("labels").append(b);
  });
  $("view").addEventListener("click", (e) => {
    if (
      chosenCity != null &&
      !e.target.closest("button,.event") &&
      !$("view").classList.contains("city-card")
    )
      chooseCity(null);
  });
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
  for (const t of map) {
    const [x, y] = coords(t.id);
    const cell = document.createElement("button");
    cell.id = "tile" + t.id;
    cell.className = "tile " + t.kind;
    cell.style.gridArea = y + 1 + "/" + (x + 1);
    cell.title = t.id + " · " + t.city + "市 · " + t.name;
    cell.dataset.district = t.d;
    cell.setAttribute("aria-label", cell.title);
    cell.onclick = () => inspect(t);
    if (["rail", "air"].includes(t.kind)) {
      const rot = x === 0 ? -90 : x === 22 ? 90 : y === 0 ? 0 : 180;
      $("board").insertAdjacentHTML(
        "beforeend",
        '<div class="terminal" style="left:' +
          ((x + 0.5) / 23) * 100 +
          "%;top:" +
          ((y + 0.5) / 15) * 100 +
          "%;transform:translate(-50%,-50%) rotate(" +
          rot +
          'deg) translateY(110%)">' +
          terminal(t.kind) +
          "</div>",
      );
    }
    $("track").append(cell);
  }
  cityMap();
}
function seller() {
  const q = state?.prompt;
  if (q?.op !== "debt" || paused || busy || !state.players[q.who].human) return null;
  if (room && (lost || sending || room.seat !== q.who || room.seats[q.who].delegated)) return null;
  return q.who;
}
let rentView = false;
function perspective() {
  if (!state) return null;
  const active = state.players[state.prompt?.who ?? state.order[state.turn]];
  return (
    state.players[room?.seat] ??
    (active.human ? active : (state.players.find((x) => x.human && !x.out) ?? active))
  );
}
$("rents").onclick = () => {
  if (state && !busy) {
    rentView = !rentView;
    board();
  }
};
function board() {
  const selling = seller(),
    offers = new Set(selling == null ? [] : saleLots(state).map((t) => t.id));
  const viewer = rentView && selling == null ? perspective() : null;
  $("rents").hidden = !state || selling != null;
  $("rents").setAttribute("aria-pressed", String(!!viewer));
  $("rents").classList.toggle("selected", !!viewer);
  const legend = $("rent-key");
  legend.hidden = !viewer;
  if (viewer)
    legend.innerHTML =
      viewer.name +
      " · 万　<b class='mine'>自有</b> <b class='free'>免</b> <b class='low'>低于现金30%</b> <b class='mid'>可付</b> <b class='high'>不足</b>";

  if (selling != null && chosenCity != null) chooseCity(null);
  $("board").classList.toggle("selling", selling != null);
  for (const t of map) {
    const a = (state?.lots ?? preview)[t.id],
      cell = $("tile" + t.id);
    const offer = offers.has(t.id);
    cell.classList.toggle("sellable", offer);
    const description = a
      ? "，玩家" + (a.owner + 1) + (station(t.id) ? "" : (a.grey ? "，灰产" : "，白产") + a.level + "级")
      : "";
    cell.setAttribute("aria-label", cell.title + description + (offer ? "，可变卖" : ""));
    const version = a ? [a.owner, a.grey, a.level].join("-") : "none";
    if (cell.dataset.version !== version) {
      cell.dataset.version = version;
      cell.style.setProperty("--stripe", a ? colors[a.owner] : districts[t.d]);
      cell.classList.toggle("owned", !!a && !station(t.id));
      cell.innerHTML = tileBody(t, a);
    }
    cell.classList.toggle(
      "active",
      state?.players[state.prompt?.who ?? state.order[state.turn]]?.pos === t.id,
    );
  }
  $("track")
    .querySelectorAll(".origin")
    .forEach((n) => n.remove());
  const points = state ? state.players.map((p) => p.home) : homes(room?.seats.length ?? count);
  points.forEach((id, i) => {
    const tile = $("tile" + id);
    tile.insertAdjacentHTML(
      "beforeend",
      '<i class="origin" style="--c:' + colors[i] + '">' + icon("flag") + "</i>",
    );
  });
  sync(state, preview, selling, offers, viewer);
}
function saleDetails(t) {
  const q = state.prompt;
  if (seller() == null || !saleLots(state).some((x) => x.id === t.id)) return "";
  const p = state.players[q.who];
  const target = q.funding ? quote(state, q.id, p) : q.sum;
  const buttons = choices(state)
    .filter((c) => c.key.endsWith(":" + t.id))
    .map((c) => {
      const balance = p.cash + proceeds(state, t.id, c.key.startsWith("cut:")) - target;
      return btn(
        c.label +
          "<small>" +
          (balance < 0 ? "仍差 " + -balance : (q.funding ? "收购后余 " : "付清后余 ") + balance) +
          " 万</small>",
        'data-rev="' + state.revision + '" data-key="' + c.key + '"',
        "option",
      );
    });
  return '<section class="sale-panel"><b id="sale-clock"></b>' + buttons.join("") + "</section>";
}
function lotInfo(t, a) {
  if (!a) return pair("购入价", t.price + " 万");
  const viewer = perspective();
  const due = (p) => toll(state, t.id, p).due + " 万";
  if (viewer.id !== a.owner)
    return pair("过路费", due(viewer)) + pair("收购价", quote(state, t.id, viewer) + " 万");
  return (
    pair("等级", a.level + " 级") +
    pair("升级费", a.level < 4 ? assetCost(t.id, a.level + 1) + " 万" : "已满级") +
    state.players
      .filter((p) => !p.out && p.id !== a.owner)
      .map((p) => pair(badge(p) + " 的过路费", due(p)))
      .join("")
  );
}
function stationInfo(t, a) {
  const viewer = perspective();
  const price = stationRate(t.id) + " 万";
  if (!a) return pair("购入价", t.price + " 万") + pair("购入后过路费", price) + "购买后可立即出发。";
  if (a.owner === viewer.id) return pair("其他玩家过路费", price);
  return pair("过路费", stationDue(state, t.id, viewer) + " 万");
}
function inspect(t) {
  const a = state?.lots[t.id];
  if (t.kind === "lot" || station(t.id)) {
    const info = station(t.id) ? stationInfo(t, a) : lotInfo(t, a);
    const home = state?.players.find((p) => p.home === t.id);
    dialog(t.name, info + (home ? pair("个人起点", badge(home)) : "") + (a ? saleDetails(t) : ""));
    if ($("sale-clock")) countdown();
    return;
  }
  const describe = {
    income:
      "普通停留可选 " +
      t.cash +
      " 万或 " +
      t.points +
      " 权力。" +
      (state?.players.some((p) => p.home === t.id)
        ? "步行或乘高铁经过、抵达自己的起点时，先领 800 万，再选 500 万或 40 权力，仅领一次。"
        : ""),
    jail: "暂停两回合。下次行动时可支付 100 万保释。",
    good: "抽取一张机会卡，立即生效。",
    fate: "抽取一张命运卡，立即判定。",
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
      (state
        ? state.players
            .filter((p) => p.home === t.id)
            .map((p) => pair("个人起点", badge(p)))
            .join("")
        : "") +
      describe[t.kind] +
      (guests.length ? "<h3>停留玩家</h3>" + guests.map(badge).join("　") : ""),
  );
}
function playerInfo(p) {
  dialog(
    p.name,
    pair("现金", p.cash + " 万") +
      pair("权力", p.power) +
      pair("总资产", worth(state, p) + " 万") +
      pair("个人起点", map[p.home].name + " · 第 " + p.home + " 格") +
      pair("当前位置", map[p.pos].name) +
      (p.shield ? "下次免租" : "") +
      "<h3>名下产业</h3>" +
      (holdings(state, p)
        .map((t) =>
          station(t.id)
            ? pair(t.name, "过路费 " + stationRate(t.id) + " 万")
            : '<details class="property"><summary>' +
              t.name +
              "</summary>" +
              lotInfo(t, state.lots[t.id]) +
              "</details>",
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
      return [q.bonus ? "已到账 800 万" : "领取收入", q.bonus ? "起点额外奖励二选一" : "现金与权力二选一"];
    case "buy":
      return [t.name, "选择白产或灰产，买入后不能转换。"];
    case "upgrade":
      return [t.name + " · " + a.level + " 级", "升级费 " + assetCost(t.id, a.level + 1) + " 万"];
    case "station":
      return [
        t.name + " · 无主",
        "购买后可立即出发，其他玩家抵达时收 " + stationRate(t.id) + " 万。放弃购买则停留。",
      ];
    case "acquire":
      return [t.name + " · 收购 " + quote(state, t.id, p) + " 万", "收购后回到一级，可重新选择白产或灰产。"];
    case "bail":
      return ["服刑剩余 " + p.jail + " 回合", "保释后可立即掷骰。服刑期间仍收取租金。"];
    case "debt": {
      const gap = (q.funding ? quote(state, t.id, p) : q.sum) - p.cash;
      return [
        q.funding ? "为收购" + t.name + "筹款" : "待付 " + q.sum + " 万",
        "现金 " +
          p.cash +
          " 万 · " +
          (gap > 0 ? "还差 " + gap + " 万" : q.funding ? "已够收购" : "付清后余 " + -gap + " 万") +
          " · " +
          (p.human
            ? "<b id='seconds'></b> 后" + (q.funding ? "结束筹款" : gap > 0 ? "自动清偿" : "自动支付")
            : "电脑清算中"),
      ];
    }
    case "air":
      return ["选择降落机场", "直飞不领起点奖励，到站后不能购买或转乘。"];
    case "rail":
      return ["高铁出行", "经过个人起点先领奖，到站后不能购买或转乘。"];
  }
}
let room = null,
  lost = false,
  queued = [],
  sending = false,
  clockDiff = 0;
const controls = network({
  prepare() {
    room = null;
    queued.length = 0;
    lost = sending = saveFailed = false;
    modal.close();
    $("toast").textContent = "";
    setup();
  },
  local: setup,
  render: receive,
  offline() {
    queued.length = 0;
    lost = true;
    sending = false;
    if (!busy) renderRoom();
    $("toast").textContent = "连接中断，正在重连…";
  },
});
function roomDialog() {
  if (room) dialog("房间 " + room.code, roomMenu(room));
}
function renderRoom() {
  if (!room) return;
  if (room.phase === "lobby") {
    if (state) {
      modal.close();
      reset();
      state = null;
      document.body.classList.remove("playing");
      $("feed").hidden = true;
    }
    $("round").textContent = "联机 · " + room.seats.length + " 人";
    $("desk").innerHTML = lobby(room);
    if (lost)
      $("desk")
        .querySelectorAll("[data-net]:not([data-net=exit])")
        .forEach((b) => (b.disabled = true));
    board();
  } else {
    paused = room.paused || lost;
    draw();
  }
  if (modal.open && $("heading").textContent === "房间 " + room.code) roomDialog();
  $("toast").textContent = lost ? "连接中断，正在重连…" : "";
}
async function receive(next, error, arrived = Date.now()) {
  if (busy) {
    if (document.hidden) queued.length = 0;
    queued.push({ next, error, arrived });
    return;
  }
  const before = room;
  const fresh = next.match && next.match.id !== before?.match?.id;
  const oldRevision = state?.revision;
  const animateMove =
    !fresh &&
    !lost &&
    next.match &&
    next.match.state.revision > oldRevision &&
    next.match.effects.length &&
    !document.hidden;
  room = next;
  sending = lost = false;
  clockDiff = room.clock - arrived;
  if (next.match) {
    if (fresh) {
      modal.close();
      reset();
      document.body.classList.add("playing");
      $("feed").hidden = false;
    } else if (
      (next.match.state.revision !== oldRevision || next.paused) &&
      $("content").querySelector("[data-concede],.sale-panel")
    )
      modal.close();
    state = next.match.state;
  }
  if (animateMove) {
    const token = generation;
    busy = true;
    $("desk")
      .querySelectorAll("[data-key]")
      .forEach((b) => (b.disabled = true));
    try {
      for (const fx of next.match.effects) {
        if (token !== generation) return;
        if (document.hidden) break;
        await animate(fx);
      }
    } catch {
      $("airspace").replaceChildren();
    }
    if (token !== generation) return;
    busy = false;
  }
  renderRoom();
  if (fresh) startCamera();
  if (error) {
    $("toast").textContent = error;
    setTimeout(() => {
      if ($("toast").textContent === error) $("toast").textContent = "";
    }, 3500);
  }
  if (queued.length) {
    const q = queued.shift();
    receive(q.next, q.error, q.arrived);
  }
}
function draw() {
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
        marker(x.id) +
        '<div><div class="row">' +
        badge(x) +
        (room?.seat === x.id ? " · 我" : room?.seats[x.id].delegated ? " · 代打" : "") +
        "<small>" +
        (x.out ? "出局" : x.jail ? "服刑 " + x.jail + " 回合" : x.shield ? "免租一次" : "") +
        "</small></div>" +
        '<div class="balance">' +
        icon("money") +
        x.cash +
        " 万 " +
        icon("bank") +
        x.power +
        '<small style="margin-left:auto">' +
        holdings(s, x).length +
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
      " 轮。" +
      (!room ? reviewLabel(s) : "") +
      "</p>" +
      (room ? btn("房间选项", "data-room", "primary") : btn("返回准备", "data-menu", "primary"));
  } else if (room && paused) {
    const absent = room.seats.flatMap((seat, i) =>
      seat.kind === "human" && !seat.online && !seat.delegated && !s.players[i].out
        ? [s.players[i].name]
        : [],
    );
    action =
      "<h2>" +
      (lost ? "正在重连" : room.hold ? "房主已暂停" : "等待重连") +
      '</h2><p class="note">' +
      (lost
        ? "网络恢复后自动同步。"
        : absent.length
          ? absent.join("、") + " 离线，房主可安排电脑代打。"
          : "进度已保存在房间。") +
      "</p>" +
      btn("房间选项", "data-room", "primary");
  } else if (paused) {
    action =
      '<h2>对局已暂停</h2><p class="note">' +
      (saveFailed ? "存档失败，请勿离开。" : "已保存到此浏览器。") +
      reviewLabel(s) +
      "</p>" +
      btn("继续游戏", "data-pause", "primary") +
      btn("返回准备", "data-menu");
  } else if (q) {
    const [title, desc] = actionText(q, p);
    action =
      "<h2>" + title + '</h2><p class="note">' + (q.op !== "roll" ? badge(p) + " · " : "") + desc + "</p>";
    if (seller() != null)
      action += '<p class="caption">点地图上的「卖」降级或卖出，凑够后可继续卖普通产业。</p>';
    if (q.op === "roll")
      action += '<div class="dice">' + (s.dice.length ? s.dice : [5, 3]).map(die).join("") + "</div>";
    if (p.human && (!room || room.seat === p.id)) {
      action += choices(s)
        .filter((c) => q.op !== "debt" || !c.key.includes(":"))
        .map((c) =>
          btn(
            (c.key === "roll" ? icon("die") : "") +
              c.label +
              (c.cost ? "<small>" + c.cost + " 万" + "</small>" : ""),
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
    } else
      action +=
        '<p class="caption">' +
        (p.human && !room?.seats[p.id].delegated ? "等待" + p.name + "选择…" : "电脑正在行动…") +
        "</p>";
  } else action = "<h2>" + p.name + ' · 结算中</h2><p class="note">' + latest[0].text + "</p>";
  $("desk").innerHTML =
    '<div class="bar row"><b>本局玩家</b>' +
    btn(speed + "×", "data-speed", "") +
    (room
      ? btn("房间 " + room.code, "data-room", "room-link")
      : btn(paused ? "继续" : "暂停", "data-pause " + (busy || s.winner !== null ? "disabled" : ""), "")) +
    '</div><div class="players">' +
    players +
    '</div><div class="action">' +
    action +
    "</div>";
  board();
  $("toast").textContent = saveFailed ? "本地存档失败，请检查浏览器存储权限" : "";
  countdown();
}
function schedule() {
  clearTimeout(timer);
  if (room || !state || busy || paused || state.winner !== null) return;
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
  async function show(label, title, detail, ms) {
    const panel = document.createElement("div");
    panel.className = "event";
    const eyebrow = document.createElement("small"),
      head = document.createElement("strong");
    eyebrow.textContent = label + " · 点击跳过";
    head.textContent = title;
    panel.append(eyebrow, head, detail);
    layer.replaceChildren(panel);
    panel.setAttribute("role", "button");
    panel.tabIndex = 0;
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, time(ms));
      panel.onclick = () => {
        clearTimeout(timeout);
        resolve();
      };
      panel.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          panel.click();
        }
      };
    });
    panel.remove();
  }
  if (fx.card) {
    beep(880, 0.18);
    const regional = fx.cityIds?.length > 0;
    const restore = regional ? showRegions() : null;
    const targets = regional || fx.sites?.length;
    if (targets) {
      $("view").classList.add("city-card");
      applyCityFocus(fx.cityIds, fx.sites);
    }
    try {
      await show(
        kinds[fx.type] + "卡 " + (fx.code ?? "") + " · " + state.players[fx.who].name,
        fx.card,
        fx.detail,
        timing.card,
      );
      if (token !== generation) return;
      await show(fx.card, "判定结果", fx.result, timing.result);
    } finally {
      if (token === generation && targets) {
        $("view").classList.remove("city-card");
        applyCityFocus(chosenCity == null ? [] : [chosenCity]);
        restore?.();
      }
    }
    if (token !== generation) return;
  }
  if (["notice", "bankrupt", "rent"].includes(fx.kind)) {
    await show(fx.kind === "rent" ? "过路费" : "本轮动态", fx.title, fx.detail, timing[fx.kind]);
    return;
  }
  if (fx.kind === "roll") {
    const dice = document.querySelector(".action .dice");
    if (dice) {
      for (let j = 0; j < 5; j++) {
        dice.innerHTML = [(j % 6) + 1, ((j * 3 + 1) % 6) + 1].map(die).join("");
        beep(240 + j * 45, 0.05);
        await wait(time(timing.roll * 0.08));
      }
      dice.innerHTML = state.dice.map(die).join("");
      await wait(time(timing.roll * 0.6));
    }
  }
  if (fx.kind === "build") {
    board();
    beep(720, 0.19);
  }
  if (["swap", "rail", "air"].includes(fx.kind)) beep(640, 0.35);
  const caption =
    fx.kind === "build"
      ? fx.detail
      : !fx.card && (fx.kind === "air" || fx.kind === "rail")
        ? state.players[fx.who].name +
          "乘" +
          (fx.kind === "rail" ? "高铁" : "飞机") +
          "前往" +
          map[fx.to].name
        : "";
  const strip = document.createElement("div");
  if (caption) {
    strip.className = "action-strip";
    strip.textContent = caption;
    layer.append(strip);
  }
  try {
    await motion(fx, time, (i) => beep(390 + i * 28, 0.045));
  } finally {
    strip.remove();
  }
}
async function act(k) {
  if (busy || paused || !state) return;
  if (room) {
    if (lost || sending || room.seat !== state.prompt?.who) return;
    sending = controls.send({ type: "play", revision: state.revision, key: k });
    if (sending)
      $("desk")
        .querySelectorAll("[data-key]")
        .forEach((b) => (b.disabled = true));
    return;
  }
  clearTimeout(timer);
  const token = generation;
  const events = sharing() ? [] : null;
  if (!observedStep(state, k, Date.now(), events)) return schedule();
  save();
  if (events) enqueue(state, events);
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
  schedule();
}
function countdown() {
  const q = state?.prompt;
  if (q?.op !== "debt" || busy || paused || !state.players[q.who].human) return;
  const n = Math.min(60, Math.max(0, Math.ceil((q.until - Date.now() - (room ? clockDiff : 0)) / 1000)));
  if ($("seconds")) $("seconds").textContent = n + " 秒";
  if ($("sale-clock"))
    $("sale-clock").textContent =
      n + " 秒后" + (q.funding ? "结束筹款" : state.players[q.who].cash < q.sum ? "自动清偿" : "自动支付");
  if (!n && !room) {
    if (modal.open) modal.close();
    act("auto");
  }
}
setInterval(countdown, 250);
$("desk").onchange = (e) => {
  if (e.target.hasAttribute("data-sharing")) setSharing(e.target.checked);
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
  if ("room" in d) roomDialog();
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
    else {
      if (b.closest(".sale-panel")) modal.close();
      act(d.key);
    }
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
    if (paused) flushReviews();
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
    (!room && reviewLabel(state) ? "<p>" + reviewLabel(state) + "</p>" : "") +
      state.log
        .slice()
        .reverse()
        .map((e) => '<div class="entry"><small>第 ' + e.round + " 轮</small>" + e.text + "</div>")
        .join(""),
  );
function initMusic() {
  const music = $("music"),
    score = $("score");
  const preference = "mini-game-arcade:tycoon:music";
  let enabled = false;
  try {
    enabled = localStorage.getItem(preference) === "on";
  } catch {}
  const show = () => {
    music.textContent = enabled ? "音乐开" : "音乐关";
    music.setAttribute("aria-pressed", String(enabled));
  };
  function savePreference() {
    try {
      localStorage.setItem(preference, enabled ? "on" : "off");
    } catch {}
    show();
  }
  async function play() {
    if (!enabled || document.hidden || !score.paused) return;
    try {
      if (score.error) score.load();
      await score.play();
    } catch (error) {
      if (error.name === "AbortError") return;
      enabled = false;
      savePreference();
      const message = "音乐播放失败，请再点一次音乐重试";
      $("toast").textContent = message;
      setTimeout(() => {
        if ($("toast").textContent === message) $("toast").textContent = "";
      }, 3500);
    }
  }
  score.volume = 0.42;
  show();
  music.onclick = () => {
    enabled = !enabled;
    savePreference();
    if (enabled) play();
    else score.pause();
  };
  // Restoring the preference must respect mobile browsers' first-gesture policy.
  let unlocked = false;
  document.addEventListener(
    "click",
    () => {
      unlocked = true;
      play();
    },
    { once: true },
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) score.pause();
    else if (unlocked) play();
  });
}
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
<h3>最后一人获胜</h3>每人从 3,500 万、0 权力出发，顺时针绕行。二人对角，三人等距，四人四角。出生不触发落点。两枚骰子相加，两枚骰子点数相同也不加掷。每人依次行动一次为一轮。点格子查详情，点玩家查资产。本地多人在同一设备上轮流操作，每步自动覆盖本机存档。<h3>联机房间</h3>房主选择总人数，好友凭房间号加入，空位可加入电脑。服务器统一结算并自动保存。房间按钮可查看个人续玩密钥或退出，原浏览器输入房间号即可续玩，换设备还需密钥。中途离线暂停，房主可让电脑代打，本人回房即接手。暂离全部玩家时保留未完对局，未开局和已结束的房间空置一天后清理。
<h3>对局复盘</h3>为分析游戏平衡，记录每局的席位、行动、掷骰、卡牌和资产变化。联机按房间号记录。本地可在开局前关闭分享，离线时暂存，联网后补传。开发者可按复盘号查询，最近一次上传后保留 7 天，不含续玩密钥。<h3>查看地图</h3>极简 2D、2.5D、3D 可随时切换，仅影响本机。极简模式下，地块色条和编号表示业主，填色段数表示等级，斜纹表示灰产。竖屏时棋盘自动转向，行进顺序不变。全图分六市，每市 12 格，金线分界。全图共 47 块普通地产、6 座交通枢纽、6 个收入格、6 个机会格、3 个命运格、3 座监狱和 1 条高速。点城市铭牌查看范围，再点一次或点空白取消。城市牌判定期间自动展示范围，结束后恢复视角。小屏开局自动跟随，拖动平移，双指或滚轮缩放。3D 模式可双指旋转或按住鼠标右键拖动，可用俯仰按钮调节视角。跟随会将当前玩家保持在视野内，手动拖动退出跟随。全图恢复默认视角。<h3>置业和升级</h3>白产、灰产同价，持有期间不能转换。再次落在自家产业可升一级。二、三、四级升级费分别为地价的 50%、80%、120%。现值为地价加历次升级费。买入和升级均不改变权力，权力不限上限。
<h3>过路费</h3>基础租金为现值的 40%。白产按 100% 加业主权力 × 0.2 个百分点，最高 120%。灰产按 100% 加（业主权力 − 来客权力）× 0.6 个百分点，最低 50%，最高 225%。最终四舍五入到万。服刑期间仍收租，灰产停业时保留免租待遇。点「租金」看自己的应付金额，点自家产业看其他玩家各自应付的金额，点对手产业看自己的过路费和收购价。
<h3>先付租，再收购</h3>落在他人普通产业上，付清过路费或免租后均可选择收购。买方权力高于、等于、低于业主时，收购价分别为现值的 100%、110%、120%。原业主获得现值，超出部分交给系统。例如现值 500 万，低权买家支付 600 万，其中原业主得 500 万，系统收 100 万。收购后重置为一级，新业主重新选白产或灰产。当次不能再升级。可在收购时变卖普通产业筹资，放弃收购也不退回已卖资产。
<h3>移动与收入</h3>步行或高铁经过、抵达个人旗帜时固定收入 800 万，再选 500 万或 40 权力，正好抵达自己的起点时，若是地产则领奖后正常买地、升级或交租，若是收入格则不重复领取。每市一个普通收入格，可选 1,100 万或 45 权力。高速免费再掷一枚骰子。直接传送不领奖。
<h3>交通资产</h3>高铁站售价 600 万，过路费 150 万，前往下一站。机场售价 800 万，过路费 250 万，可直飞其他机场。交通过路费固定，与权力无关。
<h3>抵达与出发</h3>步行落在无主站点，购买后可立即使用，放弃购买则停留。自己的站点免费。落在他人站点，即使不出发也要先付过路费，付清后可以出发或停留。出发不再扣钱。乘高铁或飞机抵达他人站点也要付过路费，到站后不得购买或连续乘坐。仅途经不收费。站点不能升级、收购或主动出售，仅在现金不足以偿债时可变卖。
<h3>交通免租</h3>机会卡直接传送或交换到站点免本次过路费，保留免租待遇。命运卡到站按正常规则处理。一次免租可抵消下一笔普通产业或交通过路费，不抵消卡牌直接罚款。
<h3>监狱与交换</h3>入狱暂停两回合，可付 100 万保释并行动。交换时同时移动，解除旧刑期，先结算抽卡者再结算对方，入狱重新计两回合。每回合最多结算 16 次落点。
<h3>债务清算</h3>60 秒内点地图上的「可卖」，降一级收回该次升级费的一半，整块卖出收回现值的一半。凑够后仍可继续卖普通产业，点确认才支付。倒计时不重置，包含离线和暂停时间。超时按整块回收价从低到高变卖，够付即停。仍不足或认输即出局，优先清偿，其余资产回收。
<h3>抽卡即生效</h3>机会、命运各 50 张，分开洗牌，抽完再洗。无效也消耗一张。按抽卡时状态判定，其他玩家包含服刑者，出局者不参与。目标并列随机取一。金额、权力四舍五入取整数。普通产业不含交通资产，免费升级计入现值，降级不退款。卡牌传送及交换不领起点奖励。
` +
      Object.entries(cards)
        .map(
          ([k, list]) =>
            `<details class="card-list"><summary>${kinds[k]}卡 · ${list.length} 张</summary>` +
            list
              .map(
                ([n, t], i) => '<div class="entry"><b>' + cardCode(k, i) + " " + n + "</b> · " + t + "</div>",
              )
              .join("") +
            "</details>",
        )
        .join(""),
  );
export function init() {
  initMusic();
  buildMap();
  prepare();
  if (controls.fromURL()) return;
  const mode = new URLSearchParams(location.search).get("mode");
  const saved = read();
  if (mode !== "new" && saved && saved.winner === null) start(saved);
  else setup();
}

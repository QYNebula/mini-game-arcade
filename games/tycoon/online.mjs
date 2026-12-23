import "../../js/room-client.js?v=4";
import "../gomoku/online-config.js";
import { marker, die } from "./art.mjs?v=2";
import { profiles, version } from "./rules.mjs?v=15";

const endpoint = globalThis.arcadeRoomEndpoint,
  client = globalThis.arcadeRooms;
const game = "tycoon";
// Seat tokens remain valid when v5 rooms upgrade.
const index = "arcade:tycoon:rooms:v5";
const $ = (id) => document.getElementById(id);
const seatNames = ["红方", "蓝方", "黄方", "紫方"];
const button = (op, text, cls = "soft", extra = "") =>
  `<button type="button" class="${cls}" data-net="${op}" ${extra}>${text}</button>`;
function sessions() {
  try {
    const list = JSON.parse(localStorage.getItem(index) || "[]");
    return list.filter(
      (s) => s.code && s.code === client.normalizeCode(s.code) && typeof s.token === "string",
    );
  } catch {
    return [];
  }
}
function remember(s, remove = false) {
  const others = sessions().filter((t) => t.code !== s.code);
  if (!remove) others.unshift(s);
  try {
    localStorage.setItem(index, JSON.stringify(others.slice(0, 20)));
  } catch {}
}
function header(text, title) {
  return `<div class="setup-head"><small>${text}</small><h1>${title}</h1><div class="dice">${die(5) + die(3) + die(4)}</div></div>`;
}
export function tabs(network = false) {
  return (
    '<div class="segment mode-tabs">' +
    button("local", "本地游戏", network ? "" : "on") +
    button("online", "联机房间", network ? "on" : "") +
    "</div>"
  );
}
function recovery(room) {
  return `<details class="recovery"><summary>换设备续玩密钥</summary><b>${room.recovery}</b><p>仅供你本人使用。换设备前记下密钥和房间号，先在原设备退出，再到新设备输入两者。</p></details>`;
}
export function lobby(r) {
  const host = r.you === r.host;
  return (
    header("联机房间 · " + seatNames[r.seat], r.code) +
    '<div class="pad">' +
    button("copy", "复制房间号", "soft copy-code") +
    (host
      ? '<div class="segment">' +
        [2, 3, 4]
          .map((n) => button("count", n + " 人", n === r.seats.length ? "on" : "", "data-n=" + n))
          .join("") +
        "</div>"
      : "") +
    r.seats
      .map((s, i) => {
        const you = i === r.seat,
          bot = s?.kind === "computer";
        let label = !s
          ? "空位"
          : bot
            ? "电脑 · " + profiles[i]
            : (you ? "我" : "玩家" + (i + 1)) +
              (s.id === r.host ? " · 房主" : "") +
              (!s.online ? " · 离线" : "");
        const control = (op, text) => button(op, text, "mini", "data-n=" + i);
        return (
          '<div class="seat">' +
          marker(i) +
          "<b>" +
          label +
          '</b><div class="tools-seat">' +
          (!s ? control("seat", "换座") : "") +
          (host
            ? !s || bot
              ? control("bot", bot ? "移除" : "加电脑")
              : !s.online
                ? control("remove", "移除")
                : ""
            : "") +
          "</div></div>"
        );
      })
      .join("") +
    '<p class="note">' +
    (host ? "邀请好友输入房间号加入，也可以用电脑补齐空位。" : "等房主安排好座位并开始游戏。") +
    "</p>" +
    (host ? button("start", "开始游戏", "primary", r.ready ? "" : "disabled") : "") +
    button("exit", "离开房间") +
    recovery(r) +
    "</div>"
  );
}
export function roomMenu(r) {
  const host = r.you === r.host;
  return (
    '<div class="row"><b>' +
    seatNames[r.seat] +
    " · " +
    (host ? "房主" : "玩家") +
    "</b>" +
    button("copy", "复制房间号", "mini") +
    "</div>" +
    r.seats
      .map((s, i) => {
        const bot = s.kind === "computer",
          out = r.match.state.players[i].out;
        const status = out ? "已出局" : bot ? "电脑" : s.online ? "在线" : s.delegated ? "电脑代打" : "离线";
        return (
          '<div class="seat">' +
          marker(i) +
          "<b>" +
          seatNames[i] +
          (s.id === r.host ? " · 房主" : "") +
          (i === r.seat ? " · 我" : "") +
          '</b><div class="tools-seat">' +
          status +
          (host && !bot && !s.online && !out && !s.delegated && r.phase === "playing"
            ? button("delegate", "电脑代打", "mini", "data-n=" + i)
            : "") +
          "</div></div>"
        );
      })
      .join("") +
    recovery(r) +
    '<p class="note">进度自动保存在房间。同浏览器再次输入房间号即可续玩。玩家离线后房主可安排电脑代打，本人重连后自动接手。</p>' +
    (host && r.phase === "playing" ? button("hold", r.hold ? "解除暂停" : "暂停对局", "primary") : "") +
    (host && r.phase === "finished" ? button("restart", "返回房间再来一局", "primary") : "") +
    button("exit", r.phase === "playing" ? "退出并保留进度" : "退出房间")
  );
}

export function network({ prepare, local, render, offline }) {
  let socket,
    session,
    current,
    epoch = 0;
  const url = (code) =>
    history.replaceState(null, "", location.pathname + (code ? "?room=" + code : "?mode=new"));
  function disconnect() {
    epoch++;
    socket?.close();
    socket = session = current = null;
  }
  function menu(code = "", error = "") {
    disconnect();
    prepare();
    url("");
    const list = sessions();
    $("desk").innerHTML =
      header("在线模式 · 2 至 4 人", "联机房间") +
      '<div class="pad">' +
      tabs(true) +
      '<p class="caption">联机操作按房间记录，供开发者复盘，保留 7 天。</p>' +
      button("create", "创建房间", "primary") +
      '<form id="join"><label for="room-code">房间号</label><div class="row"><input id="room-code" name="code" maxlength="6" autocomplete="off" placeholder="6 位房间号" required><button class="mini">加入</button></div>' +
      '<details class="recovery"><summary>换设备续玩</summary><input id="recovery" type="password" maxlength="12" autocomplete="off" placeholder="个人续玩密钥"></details></form>' +
      '<div role="status" id="net-error"></div>' +
      (list.length
        ? "<h3>最近的房间</h3>" +
          list
            .slice(0, 4)
            .map((s) => button("resume", "继续 · " + s.code, "soft", 'data-code="' + s.code + '"'))
            .join("")
        : "") +
      '<p class="note">房主可选总人数，留空位给朋友或添加电脑。联机存档与本地进度分开保存。</p></div>';
    // A static-site release and a Worker release can finish in either order.
    const menuEpoch = epoch;
    fetch(endpoint + "/health", { cache: "no-store", signal: AbortSignal.timeout(6000) })
      .then((r) => r.json())
      .then((info) => {
        if (epoch !== menuEpoch || info.service !== "arcade-rooms" || info.games?.includes(game)) return;
        $("desk").innerHTML =
          header("在线模式 · 2 至 4 人", "联机房间") +
          '<div class="pad">' +
          tabs(true) +
          '<p class="note">房间服务尚未更新到支持《进步大亨》的版本。可以先玩本地模式。</p>' +
          button("online", "重新检查") +
          "</div>";
      })
      .catch(() => {}); // A failed health probe should not prevent a join request.
    $("room-code").value = code;
    $("net-error").textContent = error;
    $("join").onsubmit = (e) => {
      e.preventDefault();
      const value = client.normalizeCode($("room-code").value);
      if (!value) {
        $("net-error").textContent = "请检查六位房间号。";
        return;
      }
      enter(value, $("recovery").value.trim().toUpperCase());
    };
  }
  async function enter(code = "", key = "") {
    disconnect();
    const turn = epoch;
    prepare();
    $("desk").innerHTML =
      header("联机房间", code || "创建房间") +
      '<div class="pad"><p id="connecting" class="note">正在连接房间服务…</p>' +
      button("online", "取消") +
      "</div>";
    const old = sessions().find((s) => s.code === code);
    try {
      let result;
      if (!code) result = await client.create(endpoint, game, version);
      else if (old || key) {
        const body = key ? { game, recovery: key } : { game, token: old.token };
        const response = await fetch(endpoint + "/api/rooms/" + code + "/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, version }),
          signal: AbortSignal.timeout(10000),
        });
        result = await response.json();
        if (!response.ok) throw Object.assign(new Error(result.message), { status: response.status });
      } else result = await client.join(endpoint, game, code, version);
      if (turn !== epoch) return;
      session = result;
      remember(result);
      url(result.code);
      socket = client.connect(
        endpoint,
        game,
        result,
        (data) => {
          if (turn !== epoch) return;
          if (data.type === "closed") {
            if (!current || current.phase === "lobby") remember(result, true);
            menu(result.code, data.message);
            return;
          }
          if (data.type === "offline") {
            if (current) offline();
            else $("connecting").textContent = "连接中断，正在重试…";
            return;
          }
          if (data.room) {
            current = data.room;
            render(current, data.type === "error" ? data.message : "");
          }
        },
        version,
      );
    } catch (e) {
      if (turn !== epoch) return;
      if (old && !key && [404, 410].includes(e.status)) remember(old, true);
      menu(code, e.status ? e.message : "房间服务暂时连接不上，请检查网络后重试。");
    }
  }
  function send(action) {
    if (!socket?.send({ ...action, match: current?.match?.id })) {
      offline();
      return false;
    }
    return true;
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-net]");
    if (!b || b.disabled) return;
    const { net, code, n } = b.dataset;
    switch (net) {
      case "local":
        disconnect();
        url("");
        local();
        break;
      case "online":
        menu();
        break;
      case "create":
        enter();
        break;
      case "resume":
        enter(code);
        break;
      case "exit":
        if (current?.phase === "lobby") {
          socket.send({ type: "leave" });
          remember(session, true);
        }
        menu();
        break;
      case "copy":
        try {
          await navigator.clipboard.writeText(current.code);
          b.textContent = "已复制";
        } catch {
          b.textContent = current.code;
        }
        break;
      case "count":
        send({ type: net, count: Number(n) });
        break;
      case "hold":
        send({ type: net, value: !current.hold });
        break;
      default:
        send({ type: net, seat: Number(n) });
    }
  });
  function fromURL() {
    const code = client.normalizeCode(new URLSearchParams(location.search).get("room"));
    if (!code) return false;
    if (sessions().some((s) => s.code === code)) enter(code);
    else menu(code);
    return true;
  }
  window.addEventListener("pagehide", disconnect);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) fromURL();
  });
  return { send, fromURL };
}

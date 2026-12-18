import { agreeDraw, claimDraw, computerAcceptsDraw, drawClaims, fresh, levels, opposite, play, promotions, restore, resign, sides, turn } from "./rules.js";
import { createComputer } from "./computer.js?v=engine1";
import { createBoard, pieceNames, sideNames } from "./board.js?v=sync1";

const rooms = globalThis.arcadeRooms;
const endpoint = globalThis.arcadeRoomEndpoint;
const gameId = "chess";
const roomKey = "mini-game-arcade:room:" + gameId;
const levelNames = { easy: "简单", normal: "普通", advanced: "困难" };
const results = {
  checkmate: "将死", stalemate: "逼和", material: "棋子不足", threefold: "三次重复局面",
  fivefold: "五次重复局面", fifty: "五十回合规则", seventyFive: "七十五回合规则",
  agreement: "同意和棋", resignation: "一方认输", resignationMaterial: "对手无足够棋子将死",
};
const panels = ["modes", "engine-panel", "solo-setup", "online-setup", "room-panel", "play-panel"];
const byId = (id) => document.getElementById(id);
const computer = createComputer();
const board = createBoard(byId("board"), chooseMove);

let panel = "modes";
let solo;
let state;
let room;
let session;
let connection;
let connected = false;
let connecting = false;
let joining = false;
let sending = false;
let clockOffset = 0;
let saved = true;
let engineFallback = false;
let computerKey;
let thinking = false;
let promotionMoves;
let claims;
let confirmAction;
let renderedMoves;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text, className, action) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function show(id) {
  if (panel === id) return;
  panel = id;
  for (const name of panels) byId(name).hidden = name !== id;
  byId("go-modes").hidden = id === "modes";
  byId(id).querySelector("h1").focus({ preventScroll: true });
}

function route(key, value) {
  const url = new URL(location.href);
  url.search = "";
  if (key) url.searchParams.set(key, value);
  history.replaceState({}, "", url);
}

function message(id, text, error = false) {
  const note = byId(id);
  note.hidden = !text;
  note.textContent = text;
  note.classList.toggle("error", error);
}

function confirm(title, detail, label, action) {
  byId("confirm-title").textContent = title;
  byId("confirm-detail").textContent = detail;
  byId("confirm-action").textContent = label;
  confirmAction = action;
  byId("confirm-dialog").returnValue = "";
  byId("confirm-dialog").showModal();
}

function readSave() {
  const save = arcadeSaves.read(gameId);
  const entry = save?.state;
  if (save?.version !== 1 || !sides.includes(entry?.side) || !levels.includes(entry?.level)) return null;
  const restored = restore(entry.moves);
  if (!restored) return null;
  const result = entry.result;
  if (!restored.result && result && Object.hasOwn(results, result.reason) && (result.winner === null || sides.includes(result.winner))) {
    restored.result = { winner: result.winner, reason: result.reason };
  }
  return { side: entry.side, level: entry.level, state: restored };
}

function resultText(result) {
  return (result.winner ? sideNames[result.winner] + "获胜" : "和棋") + " · " + results[result.reason];
}

function setSolo(next) {
  state = next;
  const score = state.result ? resultText(state.result) : "轮到" + sideNames[turn(state)];
  saved = arcadeSaves.write(gameId, {
    version: 1,
    summary: state.moves.length + " 步 · " + score,
    state: { side: solo.side, level: solo.level, moves: state.moves.map(({ uci }) => uci), result: state.result },
  });
  renderGame();
  scheduleComputer();
}

let loading;
let loaderAttempts = 0;
let loadEngine;
function stop() {
  loading?.abort();
  loading = null;
  byId("engine-retry").onclick = null;
  connection?.close();
  connection = null;
  connected = connecting = sending = false;
  session = room = solo = state = null;
  computerKey = null;
  thinking = engineFallback = false;
  computer.close();
  closeChoices();
}

function startSolo(side, level, game = fresh()) {
  if (!computer.ready || thinking) {
    computer.close();
    thinking = false;
    prepareSolo(() => startSolo(side, level, game));
    return;
  }
  computerKey = null;
  closeChoices();
  solo = { side, level };
  route("mode", "resume");
  show("play-panel");
  setSolo(game);
}

async function prepareSolo(next, interrupted = false) {
  loading?.abort();
  const controller = loading = new AbortController();
  const retry = byId("engine-retry");
  const bar = byId("engine-progress");
  const status = byId("engine-status");
  show("engine-panel");
  retry.hidden = true;
  retry.onclick = () => prepareSolo(next);
  bar.value = 0;
  status.textContent = "正在检查引擎缓存…";
  try {
    if (interrupted) throw new Error("引擎已中断，重新加载后将继续本局。");
    if (!loadEngine) {
      // Failed module imports can be cached for the lifetime of this page.
      const module = await import("./engine-loader.js?v=" + ++loaderAttempts);
      loadEngine = module.loadEngine;
    }
    if (controller.signal.aborted) return;
    const engine = await loadEngine(controller.signal, (value, text) => {
      if (controller.signal.aborted) return;
      bar.value = value;
      status.textContent = text + " · " + value + "%";
    });
    if (controller.signal.aborted) return engine.terminate();
    computer.attach(engine);
  } catch (error) {
    if (controller.signal.aborted) return;
    status.textContent = error.message.startsWith("引擎") || error.message.startsWith("Stockfish")
      ? error.message : "无法启动引擎，请检查网络或更新浏览器后重试。";
    retry.hidden = false;
    retry.focus();
    return;
  }
  loading = null;
  retry.onclick = null;
  bar.value = 100;
  next();
}

function showSolo() {
  if (!computer.ready) return prepareSolo(showSolo);
  const existing = readSave();
  byId("resume-solo").hidden = !existing;
  show("solo-setup");
}

function readSession() {
  try {
    const value = JSON.parse(localStorage.getItem(roomKey));
    if (rooms.normalizeCode(value?.code) && typeof value.token === "string" && value.token.length === 72) return value;
  } catch { /* A guest session remains usable in this tab. */ }
  return null;
}

function storeSession(value) {
  try {
    if (value) localStorage.setItem(roomKey, JSON.stringify(value));
    else if (session?.token === readSession()?.token) localStorage.removeItem(roomKey);
  } catch { /* A guest session remains usable in this tab. */ }
  session = value;
}

function showOnline(code = "", text = "") {
  show("online-setup");
  byId("room-code").value = code;
  byId("resume-room").hidden = !readSession();
  updateEntryControls();
  message("online-message", text);
}

function updateEntryControls() {
  for (const id of ["create-room", "resume-room", "join-room", "room-code"]) {
    byId(id).disabled = joining || connecting;
  }
}

function openSession(value) {
  stop();
  storeSession(value);
  route("room", value.code);
  connecting = true;
  byId("invite-url").hidden = true;
  showOnline(value.code, "正在连接房间…");
  connection = rooms.connect(endpoint, gameId, value, receive);
}

async function enterRoom(code) {
  if (joining || connecting) return;
  const previous = readSession();
  if (code && code === previous?.code) return openSession(previous);
  joining = true;
  updateEntryControls();
  message("online-message", code ? "正在加入房间…" : "正在创建房间…");
  try {
    const next = code ? await rooms.join(endpoint, gameId, code) : await rooms.create(endpoint, gameId);
    if (panel === "online-setup") openSession(next);
  } catch (error) {
    if (panel === "online-setup") message("online-message", error.status ? error.message : "房间服务暂时连不上，请稍后再试。", true);
  } finally {
    joining = false;
    updateEntryControls();
  }
}

function receive(packet) {
  if (packet.type === "closed") {
    storeSession(null);
    stop();
    route("mode", "online");
    showOnline("", packet.message);
    return;
  }
  if (packet.type === "offline") {
    connected = sending = false;
    closeChoices();
    if (state) renderGame();
    else if (room) renderRoom();
    else message("online-message", "正在重连房间…");
    scheduleComputer();
    return;
  }
  if (!packet.room) return;
  const next = packet.room;
  if (next.match?.id !== room?.match?.id || next.match?.revision !== room?.match?.revision) closeChoices();
  room = next;
  connected = true;
  connecting = sending = false;
  clockOffset = room.clock - Date.now();
  const error = packet.type === "error" ? packet.message : "";
  if (room.phase === "lobby") {
    state = null;
    show("room-panel");
    renderRoom(error);
  } else {
    state = room.match;
    show("play-panel");
    renderGame(error);
  }
  scheduleComputer();
}

function send(action, bindMatch = false) {
  if (!connected || sending) return false;
  const match = room?.match;
  const payload = bindMatch && match ? { ...action, match: match.id, revision: match.revision } : action;
  if (!connection?.send(payload)) return false;
  if (bindMatch) sending = true;
  return true;
}

function mySide() {
  return solo?.side ?? sides[room?.seats.findIndex((seat) => seat?.id === room.you)];
}

function canMove() {
  if (!state || state.result || turn(state) !== mySide()) return false;
  return Boolean(solo || (connected && !sending && room.phase === "playing" && !room.pauseUntil));
}

function closeChoices() {
  promotionMoves = null;
  for (const id of ["promotion-dialog", "claim-dialog"]) {
    if (byId(id).open) byId(id).close("cancel");
  }
}

function chooseMove(moves) {
  if (!canMove()) return;
  if (moves.length === 1 && !moves[0].promotion) submitMove(moves[0]);
  else {
    promotionMoves = moves;
    byId("promotion-dialog").returnValue = "";
    byId("promotion-dialog").showModal();
  }
}

function submitMove({ from, to, promotion, after }) {
  if (!canMove()) return;
  const move = { from, to, ...(promotion && { promotion }) };
  if (solo) {
    const next = play(state, move);
    if (next) setSolo(next);
  } else if (send({ type: "move", ...move }, true)) {
    // chess.js provides the legal position after this move, including castling and promotion.
    // Keep the official result, history and turn untouched until the server responds.
    const preview = { fen: after, moves: [{ uci: from + to + (promotion || "") }] };
    renderGame("", "", preview);
  }
}

function computerTurn() {
  if (!state || state.result) return null;
  const side = turn(state);
  if (solo) return side !== solo.side ? { key: state, level: solo.level } : null;
  const seat = room.seats[sides.indexOf(side)];
  return connected && !sending && !room.pauseUntil && room.host === room.you && seat?.kind === "computer" ?
    { key: room.match.id + "/" + room.match.revision, level: seat.level } : null;
}

function scheduleComputer() {
  const task = computerTurn();
  if (task?.key === computerKey) return;
  if (thinking) computer.close();
  computerKey = task?.key;
  thinking = Boolean(task);
  if (!task) return;
  const snapshot = state;
  computer.choose(snapshot, task.level, Boolean(solo)).then((choice) => {
    if (computerKey !== task.key) return;
    if (!choice) {
      if (solo) {
        thinking = false;
        computerKey = null;
        prepareSolo(() => { show("play-panel"); scheduleComputer(); }, true);
      }
      return;
    }
    thinking = false;
    engineFallback = choice.fallback;
    if (solo) {
      const next = play(snapshot, choice.move);
      if (next) setSolo(next);
      else message("match-message", "电脑的走法未能提交，可以结束本局后重开。", true);
    } else if (send({ type: "computerMove", ...choice.move }, true)) renderGame();
    else computerKey = undefined;
  });
}

function playerCard(side, name, active = false) {
  const card = element("section", "player" + (active ? " on-turn" : ""));
  const title = element("h2", "seat-name");
  title.append(element("span", "seat-token" + (side === "b" ? " black" : "")), sideNames[side]);
  card.append(title, element("p", "", name));
  return card;
}

function renderRoom(error = "") {
  byId("show-code").textContent = room.code;
  const host = room.host === room.you;
  byId("seats").replaceChildren(...room.seats.map((seat, index) => {
    const side = sides[index];
    const name = seat?.kind === "computer" ? "电脑 · " + levelNames[seat.level] :
      seat?.kind === "human" ? [seat.name, seat.id === room.you && "你", seat.id === room.host && "房主", !seat.online && "暂离"].filter(Boolean).join(" · ") : "空位";
    const card = playerCard(side, name);
    card.className = "seat" + (seat ? "" : " empty");
    const controls = element("div", "actions");
    if (!seat) {
      controls.append(button("坐" + sideNames[side], "secondary", () => send({ type: "seat", seat: index })));
      if (host) controls.append(button("添加电脑", "quiet", () => send({ type: "computer", seat: index, level: "normal" })));
    } else if (host && seat.kind === "computer") {
      const difficulty = element("select");
      difficulty.setAttribute("aria-label", sideNames[side] + "电脑难度");
      for (const level of levels) difficulty.add(new Option(levelNames[level], level, false, level === seat.level));
      difficulty.addEventListener("change", () => send({ type: "computer", seat: index, level: difficulty.value }));
      controls.append(difficulty, button("移除电脑", "quiet", () => send({ type: "computer", seat: index, level: null })));
    }
    for (const control of controls.children) control.disabled = !connected;
    if (controls.childElementCount) card.append(controls);
    return card;
  }));
  byId("start-room").hidden = !host;
  byId("start-room").disabled = !connected || !room.ready;
  byId("leave-room").disabled = !connected;
  const ready = host ? "两边就绪，可以开始。" : "两边就绪，等待房主开始。";
  message("room-message", error || (!connected ? "正在重连房间…" : room.notice || (room.ready ? ready : "等两边都就座后开始。")), Boolean(error));
}

function renderMoves() {
  if (renderedMoves === state.moves) return;
  const record = byId("move-record");
  const append = renderedMoves && state.moves.length >= renderedMoves.length &&
    renderedMoves.every((move, i) => move.san === state.moves[i].san);
  const start = append ? renderedMoves.length : 0;
  renderedMoves = state.moves;
  if (!append) record.replaceChildren();
  if (start % 2 && state.moves[start]) record.lastElementChild.lastElementChild.textContent = state.moves[start].san;
  for (let index = start + start % 2; index < state.moves.length; index += 2) {
    const row = element("tr");
    const count = element("th", "", String(index / 2 + 1));
    count.scope = "row";
    row.append(count, element("td", "", state.moves[index].san), element("td", "", state.moves[index + 1]?.san));
    record.append(row);
  }
  byId("record-table").hidden = !state.moves.length;
  byId("record-empty").hidden = Boolean(state.moves.length);
  const list = byId("record-scroll");
  list.scrollTop = list.scrollHeight;
}

function renderClock() {
  const pauseUntil = room?.pauseUntil;
  let label = "";
  if (connected && room?.phase === "playing" && pauseUntil) {
    const seconds = Math.max(0, Math.ceil((pauseUntil - clockOffset - Date.now()) / 1000));
    label = " · " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }
  byId("pause-remaining").textContent = label;
}

function renderGame(error = "", localNotice = "", preview = null) {
  const side = mySide();
  const toMove = turn(state);
  const done = Boolean(state.result);
  const playing = !done && Boolean(solo || connected && room.phase === "playing");
  const options = canMove();
  const checking = board.render(preview || state, side || "w", options);
  byId("mode-name").textContent = solo ? "单人对弈" : "房间 " + room.code;
  let status = sideNames[toMove] + "走棋";
  if (checking) status += " · 将军";
  if (solo && toMove !== side) status = "电脑思考中" + (checking ? " · 将军" : "");
  if (!solo && !connected) status = "连接中断，正在重连…";
  else if (room?.pauseUntil) status = "等待对手重连";
  if (done) status = resultText(state.result);
  byId("match-status").textContent = preview ? "正在同步走棋…" : status;
  renderClock();
  byId("players").replaceChildren(...sides.map((color, index) => {
    const seat = room?.seats[index];
    const difficulty = solo?.level ?? seat?.level;
    const name = color === side ? "你" : difficulty ? "电脑 · " + levelNames[difficulty] : seat?.name || "对手";
    return playerCard(color, name, !done && toMove === color);
  }));
  renderMoves();
  claims = options ? (solo ? drawClaims(state) : state.claims) : null;
  const offer = room?.match?.drawOffer;
  const offerFromSelf = offer != null && sides[offer] === side;
  const offerFromOther = offer != null && !offerFromSelf;
  byId("offer-draw").hidden = !playing || offerFromOther;
  byId("offer-draw").disabled = Boolean(sending || room?.pauseUntil || offerFromSelf);
  byId("offer-draw").textContent = offerFromSelf ? "已提议和棋" : "提议和棋";
  byId("draw-response").hidden = !playing || !offerFromOther;
  for (const id of ["accept-draw", "decline-draw"]) byId(id).disabled = sending || Boolean(room?.pauseUntil);
  byId("claim-draw").hidden = !claims;
  byId("resign").hidden = !playing;
  byId("resign").disabled = sending;
  byId("new-round").hidden = !(done && (solo || room.host === room.you));
  byId("new-round").disabled = Boolean(!solo && (!connected || sending));
  byId("leave-match").hidden = Boolean(solo);
  byId("leave-match").disabled = !connected;
  const notice = localNotice || (offerFromOther ? "对手提议和棋。" : room?.notice) ||
    (!saved && solo ? "浏览器未能保存当前棋局。" : "") || (engineFallback ? "计算引擎暂不可用，备用电脑已走棋。" : "");
  message("match-message", error || notice, Boolean(error));
}

function outcome(type, intended) {
  if (!state || state.result) return;
  if (!solo) {
    if (send({ type, intended }, true)) renderGame();
    return;
  }
  if (type === "resign") setSolo(resign(state, solo.side));
  else if (type === "claimDraw" && canMove()) {
    const next = claimDraw(state, intended);
    if (next) setSolo(next);
  } else if (type === "offerDraw") {
    if (computerAcceptsDraw(state, opposite(solo.side))) setSolo(agreeDraw(state));
    else renderGame("", "电脑选择继续对弈。");
  }
}

byId("select-solo").addEventListener("click", showSolo);
byId("select-online").addEventListener("click", () => {
  route("mode", "online");
  showOnline();
});
byId("go-modes").addEventListener("click", () => {
  stop();
  route(null);
  show("modes");
});
byId("open-rules").addEventListener("click", () => byId("rules-dialog").showModal());
byId("solo-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const options = new FormData(event.target);
  const start = () => startSolo(options.get("side"), options.get("level"));
  const existing = readSave();
  if (existing?.state.moves.length && !existing.state.result) {
    confirm("开始新局？", "新局将替换当前设备上的单人进度。", "开始新局", start);
  } else start();
});
byId("resume-solo").addEventListener("click", () => {
  const existing = readSave();
  if (existing) startSolo(existing.side, existing.level, existing.state);
});
byId("create-room").addEventListener("click", () => enterRoom());
byId("resume-room").addEventListener("click", () => {
  const value = readSession();
  if (value) openSession(value);
});
byId("join-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const code = rooms.normalizeCode(byId("room-code").value);
  if (code) enterRoom(code);
  else message("online-message", "请输入有效的 6 位房间码。", true);
});
byId("copy-invite").addEventListener("click", async () => {
  const invite = new URL(location.href);
  invite.search = "";
  invite.searchParams.set("room", room.code);
  try {
    await navigator.clipboard.writeText(invite.href);
    message("room-message", "邀请链接已复制。");
  } catch {
    const field = byId("invite-url");
    field.hidden = false;
    field.value = invite.href;
    field.select();
  }
});
byId("start-room").addEventListener("click", () => send({ type: "start" }));
byId("leave-room").addEventListener("click", () => send({ type: "leave" }));
byId("leave-match").addEventListener("click", () => {
  if (state.result) send({ type: "leave" });
  else confirm("认输并离开？", "本局将立即结算。", "认输并离开", () => send({ type: "leave" }));
});
byId("resign").addEventListener("click", () => confirm("确认认输？", "本局将立即结算。", "认输", () => outcome("resign")));
byId("offer-draw").addEventListener("click", () => outcome("offerDraw"));
byId("accept-draw").addEventListener("click", () => outcome("acceptDraw"));
byId("decline-draw").addEventListener("click", () => outcome("declineDraw"));
byId("claim-draw").addEventListener("click", () => {
  if (!claims) return;
  if (claims.now) outcome("claimDraw");
  else {
    const list = byId("claim-move");
    list.replaceChildren(...claims.moves.map(({ uci, san, reason }) => new Option(san + " · " + results[reason], uci)));
    byId("claim-dialog").returnValue = "";
    byId("claim-dialog").showModal();
  }
});
byId("claim-dialog").addEventListener("close", (event) => {
  if (event.target.returnValue === "confirm" && canMove()) outcome("claimDraw", byId("claim-move").value);
});
byId("confirm-dialog").addEventListener("close", (event) => {
  const action = confirmAction;
  confirmAction = null;
  if (event.target.returnValue === "confirm") action?.();
});
for (const piece of promotions) {
  const option = element("button", "primary", pieceNames[piece]);
  option.type = "submit";
  option.value = piece;
  byId("promotions").insertBefore(option, byId("promotions").lastElementChild);
}
byId("promotion-dialog").addEventListener("close", (event) => {
  const move = promotionMoves?.find(({ promotion }) => promotion === event.target.returnValue);
  promotionMoves = null;
  if (move) submitMove(move);
});
byId("new-round").addEventListener("click", () => {
  if (solo) startSolo(solo.side, solo.level);
  else send({ type: "restart" }, true);
});
setInterval(renderClock, 1000);

const query = new URLSearchParams(location.search);
const code = rooms.normalizeCode(query.get("room"));
const savedRoom = readSession();
if (code && code === savedRoom?.code) openSession(savedRoom);
else if (code || query.get("mode") === "online") showOnline(code || "");
else if (query.get("mode") === "resume") {
  const previous = readSave();
  if (previous) startSolo(previous.side, previous.level, previous.state);
  else showSolo();
} else if (query.get("mode") === "new") showSolo();

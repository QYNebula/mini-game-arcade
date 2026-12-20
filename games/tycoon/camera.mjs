import { timing } from "./timing.mjs?v=6";
import { map, station, toll, fare } from "./rules.mjs?v=7";
import { initModels, modelIndex } from "./buildings.mjs?v=6";
import { colors, special } from "./art.mjs?v=2";
const $ = (id) => document.getElementById(id);
export function coords(i) {
  return i < 14 ? [0, 14 - i] : i < 36 ? [i - 14, 0] : i < 50 ? [22, i - 36] : [72 - i, 14];
}
const center = (i) => {
  const [x, y] = coords(i);
  return [x - 11, y - 7];
};
const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
const view = $("view"),
  board = $("board"),
  canvas = $("models");
const pointers = new Map();
let renderer,
  three = false,
  flat = false,
  angle = 0.15,
  tilt = 0.59,
  zoom = 1,
  panX = 0,
  panY = 0,
  follow = false,
  focus = 0;
let size = 1,
  base = 1,
  w = 0,
  h = 0,
  cs = 1,
  sn = 0,
  sy = 1,
  items = [],
  pins = [],
  labels = [],
  savedView = null,
  active = 0,
  flight = null;
function project([x, y]) {
  return [w / 2 + panX + size * (cs * x - sn * y), h / 2 + panY + size * sy * (sn * x + cs * y)];
}
function position(el, x, y) {
  el.style.left = x + "px";
  el.style.top = y + "px";
}
function setPins() {
  const d = clamp(size * 0.54, 13, 39);
  for (const { id, el, sale, text, price } of labels) {
    const point = center(id);
    // Keep ticket badges in a separate row when adjacent streets are only a few pixels apart.
    if (price && station(id) && size < (flat ? 24 : 38)) {
      const axis = Math.abs(point[0]) === 11 ? 0 : 1;
      point[axis] -= Math.sign(point[axis]) * Math.max(1.25, 28 / size);
    }
    const [x, y] = project(point);
    const compactOwner = flat && station(id) && !price && !sale && size < 33;
    position(el, x, y + (price || sale ? 0 : size * sy * 0.25));
    el.style.fontSize = clamp(size * 0.29, price && size < 14 ? 8 : 9, 14) + "px";
    if (compactOwner) el.textContent = text.slice(0, 1);
    else el.textContent = price ? text : size < 33 ? (sale ? "卖" : text === "停业" ? "停" : text) : text;
  }
  for (const p of pins) {
    const [x, y] = p.point;
    const [u, v] = project([x, y]);
    const [tx, ty] = project([
      x + Math.sign(x) * (Math.abs(x) >= 10.99 ? 0.94 : 0),
      y + Math.sign(y) * (Math.abs(y) >= 6.99 ? 0.94 : 0),
    ]);
    let a = Math.atan2(ty - v, tx - u);
    if (Math.hypot(tx - u, ty - v) < 1) a = p.angle ?? 0;
    p.angle = a;
    const r = Math.max(size * 0.53 * (Math.hypot(tx - u, ty - v) / size / 0.94), size * 0.36) + d * 0.6;
    const offset = p.offset * d;
    position(p.el, u + Math.cos(a) * r - Math.sin(a) * offset, v + Math.sin(a) * r + Math.cos(a) * offset);
    p.el.style.setProperty("--angle", a + Math.atan2(offset, r) + Math.PI / 2 + "rad");
    p.el.style.width = d + "px";
    p.el.style.fontSize = Math.max(9, d * 0.56) + "px";
  }
  if (flight) {
    const { el, t, from, to } = flight;
    const [x, y] = project(from),
      [u, v] = project(to);
    position(el, x + (u - x) * t, y + (v - y) * t + (y + v > h ? -1 : 1) * Math.sin(t * Math.PI) * h * 0.15);
  }
}
let citySelection = new Set(),
  markedSites = [];
function brightness(id) {
  return markedSites.includes(id) ? 1.35 : citySelection.size && !citySelection.has(map[id].d) ? 0.56 : 1;
}
export function focusModels(selected, sites) {
  citySelection = selected;
  markedSites = sites;
  for (const o of items) o.brightness = brightness(o.id);
  renderModels();
}
export function showRegions() {
  const old = { zoom, angle, tilt, follow },
    anchor = worldAt();
  zoom = 1;
  angle = 0;
  tilt = 0.32;
  follow = false;
  draw();
  return () => {
    ({ zoom, angle, tilt, follow } = old);
    draw(anchor);
  };
}
function placeCities() {
  const labels = $("labels");
  const compactFares = flat && !$("rent-key").hidden && size < 24;
  labels.style.fontSize = clamp(size * 0.4, 10, 19) + "px";
  labels.classList.toggle("compact", size * sy < 18);
  for (const b of labels.children) {
    const at = center(+b.dataset.anchor);
    const axis = Math.abs(at[0]) === 11 ? 0 : 1;
    // Bring corner-city plates away from the adjacent side and its traffic badges.
    if (axis === 1) at[0] *= 0.8;
    const inset = clamp(1.7 + 14 / size, 2.1, 3.6);
    // Separate ticket prices from the plates along the edge, not towards the middle.
    if (compactFares) {
      if (axis === 0) at[1] = Math.sign(at[1]) * 2.8;
      else at[0] *= 0.64;
    }
    at[axis] -= Math.sign(at[axis]) * inset;
    position(b, ...project(at));
  }
}
function renderModels() {
  if (!three) return;
  renderer(
    w,
    h,
    Math.min(devicePixelRatio, 2, 3000 / Math.max(w, h)),
    size,
    w / 2 + panX,
    h / 2 + panY,
    angle,
    tilt,
    items,
  );
}
// Keep a point of the world fixed when switching projection or rotating.
function worldAt(x = 0, y = 0) {
  const u = (x - panX) / size,
    v = (y - panY) / (size * sy);
  return [cs * u + sn * v, cs * v - sn * u];
}
function draw(anchor, offsetX = 0, offsetY = 0) {
  w = view.clientWidth;
  h = view.clientHeight;
  if (!w || !h) return;
  // A quarter turn fits the same 72 cells on tall screens. Labels stay upright.
  const portrait =
    flat &&
    (h > w || (document.body.classList.contains("playing") && matchMedia("(orientation: portrait)").matches));
  if (flat && zoom === 1 && !$("rent-key").hidden) h -= $("rent-key").offsetHeight + 5;
  const yaw = three ? angle : portrait ? Math.PI / 2 : 0;
  cs = Math.cos(yaw);
  sn = Math.sin(yaw);
  sy = three ? Math.cos(tilt) : 1;
  const extX = Math.abs(cs) * 23 + Math.abs(sn) * 15,
    extY = (Math.abs(sn) * 23 + Math.abs(cs) * 15) * sy;
  base = Math.max(1, Math.min((w - 32) / (extX + 1), (h - 32) / (extY + 1)));
  size = base * zoom;
  if (zoom === 1) panX = panY = 0;
  else if (follow || anchor) {
    const [x, y] = follow ? (Array.isArray(focus) ? focus : center(focus)) : anchor;
    panX = (follow ? 0 : offsetX) - size * (cs * x - sn * y);
    panY = (follow ? 0 : offsetY) - size * sy * (sn * x + cs * y);
  }
  const limit = (v, ext, span) => {
    const m = Math.max(0, (ext - span) / 2 + size * 1.32 + 10);
    return clamp(v, -m, m);
  };
  panX = limit(panX, size * extX, w);
  panY = limit(panY, size * extY, h);
  // The screen-aligned bounds also contain empty corners of the rotated board.
  if (three && zoom > 1) {
    const [x, y] = worldAt(),
      u = clamp(x, -11.5, 11.5),
      v = clamp(y, -7.5, 7.5);
    panX = -size * (cs * u - sn * v);
    panY = -size * sy * (sn * u + cs * v);
  }
  board.style.width = size * 23 + "px";
  board.style.transform = "translate(-50%,-50%) scaleY(" + sy + ") rotate(" + yaw + "rad)";
  board.style.setProperty("--counter", -yaw + "rad");
  position(board, w / 2 + panX, h / 2 + panY);
  board.classList.toggle("tiny", size < 29);
  board.classList.toggle("portrait-board", portrait);
  $("amount").textContent = Math.round(100 * zoom) + "%";
  $("follow").classList.toggle("selected", follow);
  $("follow").setAttribute("aria-pressed", String(follow));
  placeCities();
  renderModels();
  setPins();
}
const modes = document.querySelectorAll(".switch [data-view]");
function mode(requested) {
  const anchor = worldAt();
  three = requested === "3" && !!renderer;
  flat = requested === "flat";
  const selected = three ? "3" : flat ? "flat" : "2";
  document.documentElement.classList.toggle("flat", flat);
  canvas.hidden = !three;
  board.classList.toggle("is3d", three);
  $("orbit").hidden = !three;
  for (const button of modes) {
    const current = button.dataset.view === selected;
    button.classList.toggle("selected", current);
    button.setAttribute("aria-pressed", String(current));
  }
  try {
    localStorage.setItem("tycoon-view", selected);
  } catch {}
  draw(anchor);
}
export function prepare() {
  const fallback = () => {
    renderer = null;
    $("mode3").disabled = true;
    $("mode3").title = "当前设备无法使用 WebGL";
    if (three) mode("2");
  };
  try {
    renderer = initModels(canvas, fallback);
  } catch {
    fallback();
  }
  let saved = "2";
  try {
    saved = localStorage.getItem("tycoon-view");
  } catch {}
  mode(saved);
  new ResizeObserver(() => draw(worldAt())).observe(view);
}
export function startCamera() {
  if (savedView) return;
  if (base < 26) {
    follow = true;
    zoom = clamp(42 / base, 1.6, 5);
    draw();
  }
}
export function resetCamera() {
  angle = 0.15;
  tilt = 0.59;
  zoom = 1;
  panX = panY = 0;
  follow = false;
  draw();
}
export function sync(s, preview, seller, offers, viewer) {
  // Fit every sale candidate on screen once, then let the player zoom or drag.
  let anchor;
  if (seller != null && !savedView) {
    savedView = { zoom, anchor: worldAt(), follow, angle, tilt };
    zoom = 1;
    follow = false;
    angle = 0;
    tilt = 0.35;
  } else if (seller == null && savedView) {
    if (s) ({ zoom, anchor, follow, angle, tilt } = savedView);
    savedView = null;
  }
  const lots = s ? s.lots : preview;
  items = Object.entries(lots)
    .filter(([id]) => !station(+id))
    .map(([id, a]) => {
      const [x, y] = center(+id);
      return { id: +id, x, y, index: modelIndex(a), brightness: brightness(+id) };
    });
  active = s ? (s.prompt?.who ?? s.order[s.turn]) : 0;
  const players = s ? s.players.filter((p) => !p.out) : [];
  $("pins").replaceChildren();
  labels = [];
  if (s)
    for (const key of Object.keys(lots)) {
      const id = +key,
        a = lots[id],
        sale = offers.has(id),
        travel = station(id);
      const price = viewer && seller == null;
      let text = "",
        tone = "";
      if (sale) text = "可卖";
      else if (seller != null) continue;
      else if (price) {
        const own = a.owner === viewer.id;
        const amount = travel ? fare(s, id, viewer) : toll(s, id, viewer).due;
        text = own ? "自有" : travel ? "票" + amount : amount ? String(amount) : "免";
        tone = own
          ? "mine"
          : !amount
            ? "free"
            : amount > viewer.cash
              ? "high"
              : amount < viewer.cash * 0.3
                ? "low"
                : "mid";
      } else if (travel) text = a.owner + 1 + "号";
      else if (a.grey && s.tick < s.freeze) text = "停业";
      if (!text) continue;
      const el = document.createElement("span");
      el.className = "lot-label " + (sale ? "sale" : price ? "price " + tone : travel ? "route-owner" : "");
      if (travel && !sale && !price) el.style.background = colors[a.owner];
      $("pins").append(el);
      labels.push({ id, el, sale, text, price });
    }
  pins = players.map((p) => {
    const group = players.filter((b) => b.pos === p.pos);
    const el = document.createElement("div");
    el.className = "pin" + (p.id === active ? " current" : "") + (p.jail ? " imprisoned" : "");
    el.textContent = p.id + 1;
    el.style.setProperty("--c", colors[p.id]);
    $("pins").append(el);
    return { id: p.id, el, point: center(p.pos), offset: group.indexOf(p) - (group.length - 1) / 2 };
  });
  if (s) focus = s.players[active].pos;
  draw(anchor);
}
function tween(duration, update) {
  return new Promise((done) => {
    const start = performance.now();
    const frame = (now) => {
      const t = clamp((now - start) / duration, 0, 1);
      update(t);
      if (t < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
}
export async function motion(fx, time, tick) {
  if (fx.kind === "build") {
    const item = items.find((o) => o.id === fx.id);
    const tile = $("tile" + fx.id);
    await tween(time(timing.build), (t) => {
      const k = 0.14 + 0.86 * t + 0.24 * Math.sin(Math.PI * t);
      if (item) item.lift = k;
      tile.style.scale = k;
      renderModels();
    });
    tile.style.scale = "";
    return;
  }
  const token = pins.find((p) => p.id === fx.who);
  if (!token || !["walk", "swap", "rail", "air", "transfer"].includes(fx.kind)) return;
  const from = center(fx.from),
    to = center(fx.to),
    other = pins.find((p) => p.id === fx.other);
  const steps = fx.kind === "walk" ? (fx.to - fx.from + 72) % 72 : 1;
  if (["rail", "air"].includes(fx.kind)) {
    const el = document.createElement("div");
    el.className = "float";
    el.innerHTML = special(fx.kind);
    $("pins").append(el);
    token.el.hidden = true;
    flight = { el, from, to, t: 0 };
  }
  for (let i = 0; i < steps; i++) {
    const a = token.point,
      b = fx.kind === "walk" ? center((fx.from + i + 1) % 72) : to;
    if (fx.kind === "walk") tick(i);
    await tween(time(fx.kind === "walk" ? timing.walk : timing.travel), (t) => {
      const mix = (a, b) => a.map((v, k) => v + (b[k] - v) * t);
      token.point = mix(a, b);
      if (other) other.point = mix(to, from);
      if (flight) flight.t = t;
      focus = token.point;
      if (follow && zoom > 1) draw();
      else setPins();
    });
  }
  if (flight) {
    flight.el.remove();
    flight = null;
    token.el.hidden = false;
  }
}
function magnify(z, x = w / 2, y = h / 2) {
  const next = clamp(z, 1, 5);
  panX = ((panX + w / 2 - x) * next) / zoom + x - w / 2;
  panY = ((panY + h / 2 - y) * next) / zoom + y - h / 2;
  zoom = next;
  if (zoom === 1) panX = panY = 0;
  draw();
}
for (const button of modes) button.onclick = () => mode(button.dataset.view);
$("larger").onclick = () => {
  if (zoom === 1 && pins.length) follow = true;
  magnify(zoom + 0.5);
};
$("smaller").onclick = () => magnify(zoom - 0.5);
$("overview").onclick = resetCamera;
$("follow").onclick = () => {
  follow = !follow;
  if (follow && zoom === 1) zoom = clamp(72 / base, 1.55, 5);
  draw();
};
$("locate").onclick = () => {
  const was = follow;
  follow = true;
  if (zoom === 1) zoom = clamp(72 / base, 1.55, 5);
  draw();
  follow = was;
  draw();
};
$("fullscreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else throw Error();
  } catch {
    document.body.classList.toggle("compact");
  }
};
function rotate(dx, dy) {
  const anchor = worldAt();
  angle += dx;
  tilt = clamp(tilt + dy, 0.18, 1.04);
  draw(anchor);
}
$("orbit")
  .querySelectorAll("button")
  .forEach(
    (b, i) =>
      (b.onclick = () =>
        rotate(
          ...[
            [0.2618, 0],
            [-0.2618, 0],
            [0, -0.12],
            [0, 0.12],
          ][i],
        )),
  );
view.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const r = view.getBoundingClientRect();
    follow = false;
    magnify(zoom * Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top);
  },
  { passive: false },
);
let drag = false;
view.oncontextmenu = (e) => e.preventDefault();
view.onpointerdown = (e) => {
  if (!pointers.size) drag = false;
  pointers.set(e.pointerId, e);
  if (pointers.size > 1) drag = true;
};
view.onpointermove = (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.clientX,
    dy = e.clientY - prev.clientY;
  if (!drag && Math.hypot(dx, dy) < 4) return;
  drag = true;
  view.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId);
  if (other) {
    const ax = other.clientX - prev.clientX,
      ay = other.clientY - prev.clientY,
      bx = ax - dx,
      by = ay - dy;
    const rect = view.getBoundingClientRect();
    follow = false;
    const x = (other.clientX + prev.clientX - w) / 2 - rect.left,
      y = (other.clientY + prev.clientY - h) / 2 - rect.top;
    const anchor = worldAt(x, y);
    if (three) angle += Math.atan2(by, bx) - Math.atan2(ay, ax);
    zoom = clamp((zoom * Math.hypot(bx, by)) / Math.max(1, Math.hypot(ax, ay)), 1, 5);
    draw(anchor, x + dx / 2, y + dy / 2);
  } else if (three && (e.buttons === 2 || e.shiftKey)) rotate(dx * 0.009, dy * 0.006);
  else {
    follow = false;
    panX += dx;
    panY += dy;
    draw();
  }
};
for (const name of ["pointerup", "pointercancel"])
  window.addEventListener(name, (e) => pointers.delete(e.pointerId));
view.addEventListener(
  "click",
  (e) => {
    if (drag && e.detail) e.stopPropagation();
  },
  true,
);

import { batch, initial, edition } from "./review.mjs?v=4";
import "../gomoku/online-config.js";

// Separate from the game's save: a failed or delayed upload never blocks a turn.
const url = globalThis.arcadeRoomEndpoint + "/api/tycoon/review";
const prefix = "tycoon:pending:";
const preference = "tycoon:review";
const queues = new Map();
const uuid = {
  test: (s) => typeof s === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s),
};
const week = 7 * 86400000;
let enabled = true;
try {
  enabled = localStorage.getItem(preference) !== "off";
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
    const q = JSON.parse(localStorage.getItem(key));
    if (
      enabled &&
      [3, edition].includes(q?.edition) &&
      uuid.test(q.id) &&
      q.at > Date.now() - week &&
      Array.isArray(q.events)
    )
      queues.set(q.id, q);
    else localStorage.removeItem(key);
  }
} catch {}
export function sharing() {
  return enabled;
}
export function setSharing(value) {
  enabled = value;
  if (!enabled) {
    for (const q of queues.values()) discard(q);
  }
  try {
    localStorage.setItem(preference, enabled ? "on" : "off");
  } catch {}
}
function discard(q) {
  queues.delete(q.id);
  try {
    localStorage.removeItem(prefix + q.id);
  } catch {}
}
// The save always has priority over retry storage.
export function releaseBuffer() {
  try {
    for (const id of queues.keys()) localStorage.removeItem(prefix + id);
  } catch {}
}
function persist(q) {
  try {
    if (q.events.length) localStorage.setItem(prefix + q.id, JSON.stringify({ ...q, busy: false }));
    else localStorage.removeItem(prefix + q.id);
  } catch {
    /* storage disabled / full */
  }
}
async function flush(q) {
  if (!enabled || q.busy || !q.events.length) return;
  if (q.at < Date.now() - week) return discard(q);
  const part = q.events.slice(0, 24);
  q.busy = true;
  try {
    const payload = { id: q.id, humans: q.humans, edition: q.edition, events: part };
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
      referrerPolicy: "no-referrer",
      credentials: "omit",
      signal: AbortSignal.timeout?.(12000),
    });
    if (!response.ok || queues.get(q.id) !== q) return;
    q.events = q.events.filter((e) => e.rev > part.at(-1).rev);
    persist(q);
    if (q.events.length) setTimeout(() => flush(q), 600);
  } catch {
  } finally {
    q.busy = false;
  }
}
export function openReview(s) {
  if (!enabled) return;
  try {
    const fresh = !uuid.test(s.reviewId);
    if (fresh) s.reviewId = crypto.randomUUID();
    const q = queues.get(s.reviewId) ?? batch(s, s.reviewId, []);
    queues.set(q.id, q);
    // Bound offline storage and prefer recent sessions. Revisions expose gaps on replay.
    while (queues.size > 4) discard(queues.values().next().value);
    if (fresh) enqueue(s, [initial(s)]);
    flush(q);
  } catch {}
}
export function enqueue(s, events) {
  const q = queues.get(s.reviewId);
  if (!enabled || !q || !events.length) return;
  q.at = Date.now();
  q.events.push(...events);
  if (q.events.length > 512) q.events.splice(0, q.events.length - 512);
  persist(q);
  if (q.events.length >= 20 || s.winner !== null) flush(q);
}
export function reviewLabel(s) {
  return enabled && uuid.test(s?.reviewId) ? "本地复盘号 " + s.reviewId.slice(0, 8).toUpperCase() : "";
}
export function flushReviews() {
  for (const q of queues.values()) flush(q);
}
setInterval(flushReviews, 20000);
addEventListener("pagehide", flushReviews);
addEventListener("online", flushReviews);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushReviews();
});
flushReviews();

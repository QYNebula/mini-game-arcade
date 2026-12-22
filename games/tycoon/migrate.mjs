import { step } from "./rules.mjs?v=14";
// Within-city moves keep owned streets, card locations and unfinished actions together.
const moved = new Map([
  [14, 16],
  [15, 14],
  [16, 15],
  [34, 35],
  [35, 34],
  [50, 52],
  [51, 50],
  [52, 51],
  [62, 63],
  [63, 62],
  [68, 69],
  [69, 68],
]);
export const fromV5 = (id) => moved.get(id) ?? id;

export function migrateSave(s, now = Date.now()) {
  if (s?.version !== 5) return s;
  s.lots = Object.fromEntries(Object.entries(s.lots).map(([id, lot]) => [fromV5(+id), lot]));
  for (const p of s.players) {
    const pendingLanding = s.queue.some((q) => q.op === "land" && q.who === p.id && q.id === p.pos);
    if (p.pos !== p.home || pendingLanding) p.pos = fromV5(p.pos);
  }
  s.queue = s.queue.filter((q) => q.op !== "acquire");
  for (const q of [...s.queue, s.prompt]) {
    if (q?.id != null && !q.bonus) q.id = fromV5(q.id);
  }
  delete s.reviewId;
  s.version = 6;
  s.fx = null;
  s.log.push({ round: s.round, text: "已更新地图与租金。保留原有资产，未完成的收购取消。" });
  // Rent was already settled before a purchase offer. Never pay it twice.
  if (s.prompt?.op === "acquire" || s.prompt?.funding) {
    s.prompt = null;
    while (!s.prompt && s.winner == null) step(s, null, now);
  }
  return s;
}

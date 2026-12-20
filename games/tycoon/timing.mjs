// Same timeline for local playback, room bots and the start of a debt decision.
export const timing = {
  card: 2500,
  result: 1500,
  roll: 800,
  walk: 150,
  travel: 1800,
  rent: 1500,
  build: 800,
  bankrupt: 2500,
  notice: 1200,
};
export function duration(fx) {
  const intro = fx.card ? timing.card + timing.result : 0;
  if (fx.kind === "walk") return intro + ((fx.to - fx.from + 72) % 72) * timing.walk;
  if (["swap", "rail", "air", "transfer"].includes(fx.kind)) return intro + timing.travel;
  return intro + (timing[fx.kind] ?? 0);
}

// Same timeline for local playback, room bots and the start of a debt decision.
export const timing = {
  card: 5000,
  result: 3000,
  roll: 1500,
  walk: 300,
  travel: 3000,
  rent: 2500,
  build: 1500,
  bankrupt: 4000,
  notice: 1800,
};
export function duration(fx) {
  const intro = fx.card ? timing.card + timing.result : 0;
  if (fx.kind === "walk") return intro + ((fx.to - fx.from + 72) % 72) * timing.walk;
  if (["swap", "rail", "air", "transfer"].includes(fx.kind)) return intro + timing.travel;
  return intro + (timing[fx.kind] ?? 0);
}

// Local data is unauthenticated and kept separate from server-authoritative sessions.
// Bound both the schema and the payload. Never persist arbitrary client strings.
const number = (x) => Number.isSafeInteger(x) && x >= -1 && x <= 2147483647;
const list = (v, n) => Array.isArray(v) && v.length === n && v.every(number);
const ops = new Set(
  "start turn roll walk land charge income buy upgrade acquire debt station depart bail air rail".split(" "),
);
const fields = new Set(
  "rev round op who by winner seats order lots key id source income rent offer invest fixed charge roll card".split(
    " ",
  ),
);
const keys =
  /^(?:roll|cash|power|white|grey|up|skip|takeGrey|takeWhite|fund|pay|station|train|confirm|auto|quit|(?:cut|sell|fly):[0-9]{1,2})$/;
function valid(e, n) {
  if (
    !e ||
    Object.keys(e).some((k) => !fields.has(k)) ||
    !ops.has(e.op) ||
    !["system", "timer", "bot", "human"].includes(e.by) ||
    ![e.rev, e.round, e.who, e.winner].every(number) ||
    e.rev < 0 ||
    e.round < 1 ||
    e.who >= n ||
    e.winner >= n ||
    !Array.isArray(e.seats) ||
    e.seats.length !== n ||
    !e.seats.every((v) => list(v, 6))
  )
    return false;
  if ("id" in e && (!number(e.id) || e.id < 0 || e.id >= 72)) return false;
  if ("source" in e && !["ride", "walk", "good", "fate"].includes(e.source)) return false;
  if ("key" in e && (typeof e.key !== "string" || !keys.test(e.key))) return false;
  if ("card" in e && (typeof e.card !== "string" || !/^([JM])(0[1-9]|[1-4]\d|50)$/.test(e.card)))
    return false;
  if ("lots" in e && (!Array.isArray(e.lots) || e.lots.length > 53 || !e.lots.every((v) => list(v, 4))))
    return false;
  // Older local batches may still contain two dice.
  if ("roll" in e && (!(list(e.roll, 3) || list(e.roll, 2)) || e.roll.some((v) => v < 1 || v > 6))) return false;
  for (const [name, size] of [
    ["order", n],
    ["income", 3],
    ["offer", 4],
    ["invest", 3],
    ["rent", 8],
    ["charge", 6],
  ])
    if (name in e && !list(e[name], size)) return false;
  if ("fixed" in e && (e.op !== "income" || ![300, 400, 600, 800].includes(e.fixed))) return false;
  if (
    e.invest &&
    (e.id == null ||
      !["buy", "upgrade"].includes(e.op) ||
      e.invest[0] < 1 ||
      e.invest[0] > 4 ||
      ![0, 1].includes(e.invest[1]) ||
      e.invest[2] <= 0)
  )
    return false;
  const seat = (i) => i >= 0 && i < n;
  if (
    e.lots?.some(
      ([id, owner, level, grey]) =>
        id < 0 || id >= 72 || !seat(owner) || level < 1 || level > 4 || ![0, 1].includes(grey),
    )
  )
    return false;
  if (
    e.who === -1 &&
    (e.by !== "system" ||
      e.key ||
      e.fixed ||
      e.invest ||
      e.income ||
      e.roll ||
      e.card ||
      e.rent ||
      e.charge ||
      e.offer)
  )
    return false;
  if (e.rent && (e.rent[1] < 1 || e.rent[1] > 4 || ![0, 1].includes(e.rent[2]))) return false;
  if (e.charge && e.charge[0] !== -1 && !seat(e.charge[0])) return false;
  if ((e.rent || e.offer) && e.id == null) return false;
  if ((e.rent && !seat(e.rent[0])) || (e.offer && !seat(e.offer[0]))) return false;
  return true;
}
export function validBatch(data) {
  if (!data || Object.keys(data).some((k) => !["id", "edition", "humans", "events"].includes(k)))
    return false;
  const { id, edition, humans, events } = data;
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) &&
    (edition === 3 || edition === 4) &&
    Array.isArray(humans) &&
    [2, 3, 4].includes(humans.length) &&
    humans[0] === 1 &&
    humans.every((h) => h === 0 || h === 1) &&
    Array.isArray(events) &&
    events.length > 0 &&
    events.length <= 32 &&
    events.every(
      (e, i) =>
        valid(e, humans.length) &&
        (edition === 3
          ? !e.invest && !e.fixed
          : e.op !== "acquire" && !e.offer && !["fund", "takeGrey", "takeWhite"].includes(e.key)) &&
        (!i || e.rev > events[i - 1].rev),
    )
  );
}

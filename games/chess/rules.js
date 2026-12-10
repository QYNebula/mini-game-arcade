import { Chess, DEFAULT_POSITION } from "./vendor/chess.mjs";

export const sides = Object.freeze(["w", "b"]);
export const levels = Object.freeze(["easy", "normal", "advanced"]);
export const promotions = Object.freeze(["q", "r", "b", "n"]);
export const opposite = (side) => side === "w" ? "b" : "w";
const square = /^[a-h][1-8]$/;
const repeatKey = (fen) => fen.split(" ").slice(0, 4).join(" ");
const quietPlies = (fen) => Number(fen.split(" ")[4]);
const draw = (reason) => ({ winner: null, reason });

export function fresh() {
  return { fen: DEFAULT_POSITION, moves: [], repetitions: { [repeatKey(DEFAULT_POSITION)]: 1 }, result: null };
}

export function decodeMove(value) {
  if (typeof value !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value)) return null;
  return { from: value.slice(0, 2), to: value.slice(2, 4), ...(value.length === 5 && { promotion: value[4] }) };
}

export const encodeMove = ({ from, to, promotion }) => from + to + (promotion || "");
export const turn = (state) => state.fen.split(" ")[1];

export function play(state, action) {
  if (state.result || typeof action?.from !== "string" || typeof action.to !== "string" ||
      !square.test(action.from) || !square.test(action.to)) return null;
  const board = new Chess(state.fen);
  const needsPromotion = board.get(action.from)?.type === "p" &&
    action.to[1] === (board.turn() === "w" ? "8" : "1");
  if (needsPromotion ? !promotions.includes(action.promotion) : action.promotion !== undefined) return null;
  let move;
  try {
    move = board.move({ from: action.from, to: action.to, promotion: action.promotion });
  } catch {
    return null;
  }
  const fen = board.fen();
  const key = repeatKey(fen);
  const irreversible = quietPlies(fen) === 0 || fen.split(" ")[2] !== state.fen.split(" ")[2];
  const repetitions = irreversible ? { [key]: 1 } :
    { ...state.repetitions, [key]: (state.repetitions[key] || 0) + 1 };
  let result = null;
  if (board.isCheckmate()) result = { winner: move.color, reason: "checkmate" };
  else if (board.isStalemate()) result = draw("stalemate");
  else if (board.isInsufficientMaterial()) result = draw("material");
  else if (repetitions[key] >= 5) result = draw("fivefold");
  else if (quietPlies(fen) >= 150) result = draw("seventyFive");
  return { fen, moves: [...state.moves, { uci: encodeMove(move), san: move.san }], repetitions, result };
}

export function restore(moves) {
  if (!Array.isArray(moves) || moves.length > 20_000) return null;
  let state = fresh();
  for (const uci of moves) {
    state = play(state, decodeMove(uci));
    if (!state) return null;
  }
  return state;
}

function claimReason(fen, occurrences) {
  if (occurrences >= 3) return "threefold";
  if (quietPlies(fen) >= 100) return "fifty";
  return null;
}

export function drawClaims(state) {
  if (state.result) return null;
  const now = claimReason(state.fen, state.repetitions[repeatKey(state.fen)]);
  if (now) return { now, moves: [] };
  if (quietPlies(state.fen) < 99 && !Object.values(state.repetitions).some((count) => count >= 2)) return null;
  const moves = new Chess(state.fen).moves({ verbose: true }).flatMap((move) => {
    const reason = claimReason(move.after, (state.repetitions[repeatKey(move.after)] || 0) + 1);
    return reason ? [{ uci: encodeMove(move), san: move.san, reason }] : [];
  });
  return moves.length ? { now: null, moves } : null;
}

export function claimDraw(state, intended) {
  if (state.result) return null;
  const candidate = intended === undefined ? state : play(state, decodeMove(intended));
  if (!candidate) return null;
  const reason = claimReason(candidate.fen, candidate.repetitions[repeatKey(candidate.fen)]);
  return reason ? { ...state, result: draw(reason) } : null;
}

export function agreeDraw(state) {
  return { ...state, result: draw("agreement") };
}

export function resign(state, side) {
  const winner = opposite(side);
  const hasPieces = new Chess(state.fen).board().flat().some((piece) => piece?.color === winner && piece.type !== "k");
  return { ...state, result: hasPieces ? { winner, reason: "resignation" } : draw("resignationMaterial") };
}

const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function computerAcceptsDraw(state, side) {
  if (state.moves.length < 20) return false;
  const balance = new Chess(state.fen).board().flat().reduce((score, piece) =>
    piece ? score + (piece.color === side ? 1 : -1) * values[piece.type] : score, 0);
  return balance <= 1;
}

export function backupMove(state, level) {
  const options = new Chess(state.fen).moves({ verbose: true });
  const score = (move) => (move.san.endsWith("#") ? 100 : 0) + (values[move.captured] || 0) +
    (move.promotion ? values[move.promotion] - 1 : 0) + (move.san.endsWith("+") ? 0.3 : 0);
  options.sort((a, b) => score(b) - score(a));
  const picks = level === "easy" ? 4 : level === "normal" ? 2 : 1;
  const chosen = options[Math.floor(Math.random() * Math.min(options.length, picks))];
  return chosen ? decodeMove(encodeMove(chosen)) : null;
}

export { Chess };

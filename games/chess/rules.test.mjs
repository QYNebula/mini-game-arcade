import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess, claimDraw, decodeMove, drawClaims, fresh, play, resign, restore } from "./rules.js";

const position = (fen) => ({ fen, moves: [], repetitions: {}, result: null });
const move = (state, uci) => play(state, decodeMove(uci));

test("castling moves both pieces and cannot cross an attacked square", () => {
  const game = restore("e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1".split(" "));
  const board = new Chess(game.fen);
  assert.equal(board.get("g1")?.type, "k");
  assert.equal(board.get("f1")?.type, "r");
  assert.equal(game.moves.at(-1).san, "O-O");
  const attacked = position("4k3/8/8/8/2b5/8/8/4K2R w K - 0 1");
  assert.equal(move(attacked, "e1g1"), null);
});

test("en passant expires and is illegal if it exposes the mover's king", () => {
  const open = restore("e2e4 a7a6 e4e5 d7d5".split(" "));
  const taken = move(open, "e5d6");
  const board = new Chess(taken.fen);
  assert.equal(board.get("d5"), undefined);
  assert.equal(board.get("d6")?.color, "w");
  const tooLate = restore("e2e4 a7a6 e4e5 d7d5 a2a3 h7h6".split(" "));
  assert.equal(move(tooLate, "e5d6"), null);
  const pinned = position("4r1k1/8/8/3pP3/8/8/8/4K3 w - d6 0 20");
  assert.equal(move(pinned, "e5d6"), null);
});

test("promotion requires a choice and permits all four standard pieces", () => {
  const game = position("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(move(game, "a7a8"), null);
  assert.equal(move(fresh(), "e2e4q"), null);
  for (const choice of ["q", "r", "b", "n"]) {
    const next = move(game, "a7a8" + choice);
    assert.equal(new Chess(next.fen).get("a8")?.type, choice);
    assert.equal(next.moves[0].uci, "a7a8" + choice);
  }
});

test("threefold permits a claim on the current position or an intended legal move", () => {
  const cycle = ["g1f3", "g8f6", "f3g1", "f6g8"];
  const before = restore([...cycle, ...cycle.slice(0, 3)]);
  assert.deepEqual(drawClaims(before), { now: null, moves: [{ uci: "f6g8", san: "Ng8", reason: "threefold" }] });
  assert.equal(claimDraw(before), null);
  assert.equal(claimDraw(before, "h7h6"), null);
  const claimed = claimDraw(before, "f6g8");
  assert.equal(claimed.moves.length, 7);
  assert.deepEqual(claimed.result, { winner: null, reason: "threefold" });
  const after = restore([...cycle, ...cycle]);
  assert.equal(after.result, null);
  assert.equal(drawClaims(after).now, "threefold");
  assert.equal(restore([...after.moves, ...cycle, ...cycle].map((entry) => entry.uci ?? entry)).result.reason, "fivefold");
});

test("the 50-move claim and automatic 75-move rule use halfmoves and checkmate takes precedence", () => {
  const before = position("7k/8/8/8/8/8/R7/7K w - - 99 100");
  assert.equal(claimDraw(before, "a2a3").result.reason, "fifty");
  assert.equal(move(before, "a2a3").result, null);
  const long = position("7k/8/8/8/8/8/R7/7K w - - 149 100");
  assert.equal(move(long, "a2a3").result.reason, "seventyFive");
  const mate = position("7k/5Q2/6K1/8/8/8/8/8 w - - 149 100");
  assert.deepEqual(move(mate, "f7g7").result, { winner: "w", reason: "checkmate" });
});

test("stalemate and insufficient material draw automatically", () => {
  const stale = position("7k/8/6K1/5Q2/8/8/8/8 w - - 0 1");
  assert.equal(move(stale, "f5f7").result.reason, "stalemate");
  const capture = position("7k/8/8/8/4n3/3B4/8/7K w - - 0 1");
  assert.equal(move(capture, "d3e4").result.reason, "material");
  const loneKing = position("7k/8/8/8/8/8/R7/7K w - - 0 1");
  assert.equal(resign(loneKing, "w").result.winner, null);
});

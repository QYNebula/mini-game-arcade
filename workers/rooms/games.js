import "../../games/gomoku/rules.js";
import "../../games/gomoku/computer.js";
import * as chess from "../../games/chess/rules.js";

const rules = globalThis.GomokuRules;
const computer = globalThis.GomokuComputer;

export const games = Object.freeze({
  gomoku: {
    seats: 2,
    levels: ["normal", "advanced"],
    start: rules.fresh,
    turn: (state) => state.turn - 1,
    move: (state, action) => rules.play(state, action.position),
    computer: (state, level) => rules.play(state, computer.choose(state, level)),
    finished: (state) => Boolean(state.result),
    view: (state) => ({ moves: state.moves }),
  },
  chess: {
    seats: 2,
    levels: chess.levels,
    start: chess.fresh,
    turn: (state) => chess.sides.indexOf(chess.turn(state)),
    move: chess.play,
    computerOnClient: true,
    finished: (state) => Boolean(state.result),
    resign: (state, seat) => chess.resign(state, chess.sides[seat]),
    draw: {
      claim: chess.claimDraw,
      agree: chess.agreeDraw,
      computerAccepts: (state, seat) => chess.computerAcceptsDraw(state, chess.sides[seat]),
    },
    view: (state, seat) => ({
      fen: state.fen, moves: state.moves, result: state.result,
      claims: chess.turn(state) === chess.sides[seat] ? chess.drawClaims(state) : null,
    }),
  },
});

import { Chess } from "./rules.js";

export const sideNames = { w: "白方", b: "黑方" };
export const pieceNames = { k: "王", q: "后", r: "车", b: "象", n: "马", p: "兵" };
const glyphs = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const files = "abcdefgh";
const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export function createBoard(container, choose) {
  let side;
  let fields = [];
  let position;
  let fen;
  let lastMove;
  let allowed = false;
  let selected;
  let legal = [];
  let focusIndex = 52;

  function placeCoordinate(button, type, text) {
    const label = document.createElement("span");
    label.className = "coordinate " + type;
    label.textContent = text;
    label.setAttribute("aria-hidden", "true");
    button.append(label);
  }

  function build(nextSide) {
    side = nextSide;
    fields = [];
    const rows = Array.from({ length: 8 }, (_, row) => {
      const line = document.createElement("div");
      line.className = "board-row";
      line.setAttribute("role", "row");
      for (let column = 0; column < 8; column++) {
        const file = side === "w" ? column : 7 - column;
        const rank = side === "w" ? 8 - row : row + 1;
        const square = files[file] + rank;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "square" + ((file + rank) % 2 ? " dark" : "");
        button.dataset.square = square;
        button.setAttribute("role", "gridcell");
        const index = fields.length;
        button.tabIndex = index === focusIndex ? 0 : -1;
        const symbol = document.createElement("span");
        symbol.className = "piece";
        symbol.setAttribute("aria-hidden", "true");
        button.append(symbol);
        if (column === 0) placeCoordinate(button, "rank", rank);
        if (row === 7) placeCoordinate(button, "file", files[file]);
        button.addEventListener("focus", () => {
          fields[focusIndex].button.tabIndex = -1;
          button.tabIndex = 0;
          focusIndex = index;
        });
        button.addEventListener("click", () => select(square));
        fields.push({ button, square, symbol });
        line.append(button);
      }
      return line;
    });
    container.replaceChildren(...rows);
  }

  function paint() {
    const checking = position.inCheck();
    for (const { button, square, symbol } of fields) {
      const piece = position.get(square);
      const targets = legal.filter(({ to }) => to === square);
      button.classList.toggle("last", lastMove?.from === square || lastMove?.to === square);
      button.classList.toggle("target", targets.length > 0);
      button.classList.toggle("capture", targets.some(({ captured }) => Boolean(captured)));
      button.classList.toggle("selected", square === selected);
      button.classList.toggle("checked", checking && piece?.type === "k" && piece.color === position.turn());
      button.setAttribute("aria-selected", String(square === selected));
      button.setAttribute("aria-label", square + (piece ? " · " + sideNames[piece.color] + pieceNames[piece.type] : " · 空格") +
        (targets.length ? " · 可走" : ""));
      symbol.classList.toggle("white", piece?.color === "w");
      const glyph = piece ? glyphs[piece.type] : "";
      if (symbol.textContent !== glyph) symbol.textContent = glyph;
    }
  }

  function select(square) {
    if (!allowed) return;
    const moves = legal.filter(({ to }) => to === square);
    if (moves.length) {
      choose(moves);
      return;
    }
    selected = selected !== square && position.get(square)?.color === position.turn() ? square : null;
    legal = selected ? position.moves({ square: selected, verbose: true }) : [];
    paint();
  }

  container.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && selected) {
      selected = null;
      legal = [];
      paint();
      return;
    }
    if (!Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    const [dr, dc] = directions[event.key];
    const row = Math.floor(focusIndex / 8) + dr;
    const col = focusIndex % 8 + dc;
    if (row >= 0 && row < 8 && col >= 0 && col < 8) fields[row * 8 + col].button.focus();
  });

  function render(state, orientation, canMove) {
    if (side !== orientation) build(orientation);
    if (fen !== state.fen) {
      fen = state.fen;
      position = new Chess(fen);
      const uci = state.moves.at(-1)?.uci;
      lastMove = uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
      selected = null;
      legal = [];
    }
    allowed = canMove;
    if (!allowed) {
      selected = null;
      legal = [];
    }
    paint();
    return position.inCheck();
  }

  return { render };
}

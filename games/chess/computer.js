import { backupMove, decodeMove } from "./rules.js";

const workerUrl = new URL("./vendor/stockfish-18-lite-single.js", import.meta.url);
const profiles = {
  easy: { skill: 0, search: "depth 2" },
  normal: { skill: 8, search: "movetime 220" },
  advanced: { skill: 19, search: "movetime 700" },
};

export function createComputer(report = () => {}) {
  let worker;
  let ready = false;
  let pending;

  function trace(event) {
    if (!pending) return;
    const { started, searching, level, turn } = pending;
    const now = performance.now();
    report({ turn, level, event, ms: Math.round(now - started),
      search: searching == null ? null : Math.round(now - searching) });
  }

  let turns = 0;
  function finish(move, fallback = false) {
    if (!pending) return;
    const { timer, resolve } = pending;
    clearTimeout(timer);
    pending = null;
    resolve(move ? { move, fallback } : null);
  }

  function close() {
    trace("cancel");
    worker?.terminate();
    worker = null;
    ready = false;
    finish(null);
  }

  function fail(reason) {
    if (!pending) return close();
    const { state, level } = pending;
    trace(reason);
    finish(backupMove(state, level), true);
    close();
  }

  function search() {
    const { state, level } = pending;
    pending.searching = performance.now();
    const { skill, search } = profiles[level];
    worker.postMessage("setoption name Skill Level value " + skill);
    const moves = state.moves.map(({ uci }) => uci).join(" ");
    worker.postMessage("position startpos" + (moves ? " moves " + moves : ""));
    worker.postMessage("go " + search);
  }

  function receive(event) {
    if (event.currentTarget !== worker || typeof event.data !== "string") return;
    for (const line of event.data.split(/\r?\n/)) {
      if (line === "uciok" && pending) {
        trace("uciok");
        ready = true;
        search();
      } else if (line.startsWith("bestmove ") && pending) {
        const move = decodeMove(line.split(/\s+/)[1]);
        if (move) {
          trace("bestmove");
          finish(move);
        } else fail("invalid");
      }
    }
  }

  function choose(state, level) {
    if (pending) close();
    return new Promise((resolve) => {
      pending = { state, level, resolve, turn: ++turns, started: performance.now(),
        timer: setTimeout(() => fail("timeout"), ready ? 6_000 : 30_000) };
      trace(ready ? "reuse" : "start");
      try {
        if (ready) search();
        else {
          worker = new Worker(workerUrl);
          worker.addEventListener("message", receive);
          worker.addEventListener("error", (event) => {
            if (event.currentTarget !== worker) return;
            event.preventDefault();
            fail("worker-error");
          });
          worker.postMessage("uci");
        }
      } catch {
        fail("exception");
      }
    });
  }

  return { choose, close };
}

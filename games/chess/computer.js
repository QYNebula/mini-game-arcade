import { backupMove, decodeMove } from "./rules.js";

const workerUrl = new URL("./vendor/stockfish-18-lite-single.js", import.meta.url);
const profiles = {
  easy: { skill: 0, search: "depth 2" },
  normal: { skill: 8, search: "movetime 220" },
  advanced: { skill: 19, search: "movetime 700" },
};

export function createComputer() {
  let worker;
  let ready = false;
  let pending;

  function finish(move, fallback = false) {
    if (!pending) return;
    const { timer, resolve } = pending;
    clearTimeout(timer);
    pending = null;
    resolve(move ? { move, fallback } : null);
  }

  function close() {
    worker?.terminate();
    worker = null;
    ready = false;
    finish(null);
  }

  function fail() {
    if (!pending) return close();
    const { state, level } = pending;
    if (pending.strict) finish(null);
    else finish(backupMove(state, level), true);
    close();
  }

  function search() {
    const { state, level } = pending;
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
        ready = true;
        search();
      } else if (line.startsWith("bestmove ") && pending) {
        const move = decodeMove(line.split(/\s+/)[1]);
        if (move) finish(move);
        else fail();
      }
    }
  }

  function listen() {
    worker.addEventListener("message", receive);
    worker.addEventListener("error", (event) => {
      if (event.currentTarget !== worker) return;
      event.preventDefault();
      fail();
    });
  }

  function attach(engine) {
    close();
    worker = engine;
    listen();
    ready = true;
  }

  function choose(state, level, strict = false) {
    if (strict && !ready) return Promise.resolve(null);
    if (pending) close();
    return new Promise((resolve) => {
      pending = { state, level, strict, resolve, timer: setTimeout(fail, ready ? 6_000 : 30_000) };
      try {
        if (ready) search();
        else {
          worker = new Worker(workerUrl);
          listen();
          worker.postMessage("uci");
        }
      } catch {
        fail();
      }
    });
  }

  return { choose, close, attach, get ready() { return ready; } };
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const client = readFileSync(new URL("../../js/room-client.js", import.meta.url), "utf8");

for (const game of ["gomoku", "chess"]) {
  test(game + " keeps server snapshots immutable and resyncs on a missing move", () => {
    const sockets = [], received = [];
    class WebSocket {
      constructor(url, protocols) {
        this.protocols = protocols;
        sockets.push(this);
      }
      addEventListener(event, fn) { this[event + "Handler"] = fn; }
      update(match) { this.messageHandler({ data: JSON.stringify({ type: "state", room: { match } }) }); }
      close() { this.closeHandler({ code: 1000 }); }
    }
    const context = { WebSocket, clearInterval, setTimeout: fn => fn() };
    runInNewContext(client, context);
    context.arcadeRooms.connect("https://test.invalid", game, { code: "ABCDEF", token: "test" },
      data => received.push(data.room?.match || data.type));
    const first = sockets[0];
    assert.equal(first.protocols.at(-1), "move-delta-v1");
    const last = game === "gomoku" ? 0 : { uci: "e2e4", san: "e4" };
    first.update({ id: "a", revision: 0, moves: [] });
    first.update({ id: "a", revision: 1, ply: 1, last });
    assert.equal(received[0].moves.length, 0);
    assert.deepEqual(structuredClone(received[1].moves), [last]);
    first.update({ id: "a", revision: 3, ply: 3, last });
    assert.equal(received.at(-1), "offline");
    assert.equal(sockets[1].protocols.length, 2);
    sockets[1].update({ id: "a", revision: 3, moves: [last, last, last] });
    assert.equal(received.at(-1).moves.length, 3);
  });
}

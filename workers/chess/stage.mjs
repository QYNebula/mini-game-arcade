import { cp, mkdir, rm, writeFile } from "node:fs/promises";

const source = new URL("../../", import.meta.url);
const destination = new URL("./public/", import.meta.url);
const files = [
  ...["index.html", "styles.css", "board.js", "computer.js", "game.js", "rules.js", "vendor"]
    .map((name) => "games/chess/" + name),
  "assets/chess.webp",
  "js/save-store.js",
  "js/room-client.js",
];

await rm(destination, { recursive: true, force: true });
await Promise.all(files.map(async (path) => {
  const target = new URL(path, destination);
  await mkdir(new URL("./", target), { recursive: true });
  await cp(new URL(path, source), target, { recursive: true });
}));

const roomConfig = new URL("games/gomoku/online-config.js", destination);
await mkdir(new URL("./", roomConfig), { recursive: true });
// The hosted copy uses this Worker for both HTTP requests and WebSockets.
await writeFile(roomConfig, "globalThis.arcadeRoomEndpoint = location.origin;\n");

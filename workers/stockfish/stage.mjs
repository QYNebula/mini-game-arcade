import { mkdir, copyFile, writeFile } from "node:fs/promises";
const output = new URL("./public/", import.meta.url);
await mkdir(output, { recursive: true });
for (const name of ["stockfish-18-lite-single.wasm", "stockfish-18-lite-single.js", "Stockfish-COPYING.txt"]) {
  await copyFile(new URL("../../games/chess/vendor/" + name, import.meta.url), new URL(name, output));
}
await writeFile(new URL("_headers", output), "/*\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=86400\n");

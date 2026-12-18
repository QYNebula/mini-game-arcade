// Stockfish 18 Lite single-threaded. Pin both files before executing either source.
const files = [
  ["js", 21429, "5243fd9b276cab7dfe3ad1d43ab9ead73568fac76468c614242977a210c4a391"],
  ["wasm", 7295411, "a8fbc05ec6920b56d7485826dcb02c5ffd2826bcbf751cf973046f237a9096f1"],
];
const total = files.reduce((sum, [, size]) => sum + size, 0);

async function verified(blob, size, hash) {
  if (blob?.size !== size) return false;
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") === hash;
}

async function loadFile([ext, size, hash], signal, progress) {
  const name = "stockfish-18-lite-single." + ext;
  const local = new URL("./vendor/" + name, import.meta.url);
  const key = local.href + "?sha256=" + hash;
  let cache;
  try {
    cache = await caches.open("arcade-stockfish-18");
    const saved = await cache.match(key);
    const blob = await saved?.blob();
    if (await verified(blob, size, hash)) {
      progress(size, "读取本地缓存");
      return blob;
    }
  } catch { /* Private browsing may disable storage. */ }

  for (const url of ["https://stockfish.hmarcade.dpdns.org/" + name, local.href]) {
    if (signal.aborted) throw signal.reason;
    const request = new AbortController();
    const cancel = () => request.abort();
    signal.addEventListener("abort", cancel);
    let timer;
    const label = url === local.href ? "从游戏大厅下载" : "下载棋力引擎";
    try {
      progress(0, label);
      timer = setTimeout(cancel, 12000);
      const response = await fetch(url, { signal: request.signal, credentials: "omit", cache: "no-cache" });
      if (!response.ok) continue;
      const reader = response.body?.getReader();
      const chunks = [];
      let bytes = 0;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(timer);
          timer = setTimeout(cancel, 15000);
          bytes += value.length;
          if (bytes > size) throw new Error("Oversized file");
          chunks.push(value);
          progress(bytes, label);
        }
      } else chunks.push(await response.arrayBuffer());
      const blob = new Blob(chunks, { type: ext === "js" ? "text/javascript" : "application/wasm" });
      if (!await verified(blob, size, hash)) continue;
      cache?.put(key, new Response(blob)).catch(() => {});
      return blob;
    } catch { /* Try the other copy on network failure. */ }
    finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      cancel();
    }
  }
  throw new Error("引擎文件下载或校验失败，请检查网络后重试。");
}

export async function loadEngine(signal, progress) {
  const blobs = [];
  let loaded = 0;
  for (const file of files) {
    blobs.push(await loadFile(file, signal, (n, text) => progress(Math.floor((loaded + n) * 99 / total), text)));
    loaded += file[1];
  }
  if (signal.aborted) throw signal.reason;
  progress(99, "正在启动 Stockfish");
  const urls = blobs.map(blob => URL.createObjectURL(blob));
  try {
    return await new Promise((resolve, reject) => {
      // Stockfish accepts the WASM location in the worker URL fragment.
      const worker = new Worker(urls[0] + "#" + encodeURIComponent(urls[1]));
      const timer = setTimeout(fail, 20000);
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener("abort", fail);
        worker.onmessage = worker.onerror = null;
      }
      function fail() {
        finish();
        worker.terminate();
        reject(new Error("Stockfish 启动失败，请重试。"));
      }
      signal.addEventListener("abort", fail);
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        if (data === "uciok") worker.postMessage("isready");
        if (data === "readyok") {
          finish();
          resolve(worker);
        }
      };
      worker.postMessage("uci");
    });
  } finally {
    urls.forEach(url => URL.revokeObjectURL(url));
  }
}

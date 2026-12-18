const lobbyUrl = "https://qynebula.github.io/mini-game-arcade/";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/games/chess/index.html" + url.search },
      });
    }
    if (url.pathname === "/index.html") return Response.redirect(lobbyUrl, 302);

    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return Response.json({ message: "这个站点无法连接房间。" }, { status: 403 });
    }
    if (/^\/engine-log\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(url.pathname)) {
      const store = env.ENGINE_LOG;
      return store.get(store.idFromName(url.pathname)).fetch(request);
    }
    const roomRequest = new Request(request);
    // Requests from this origin can use the internal room binding without public CORS.
    roomRequest.headers.delete("Origin");
    return env.ROOM_SERVICE.fetch(roomRequest);
  },
};

export class EngineLog {
  constructor(ctx) {
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const previous = await this.storage.get("log");
    if (request.method === "GET") {
      return Response.json(previous || [], { status: previous ? 200 : 404, headers: { "Cache-Control": "no-store" } });
    }
    const size = Number(request.headers.get("content-length"));
    if (request.method !== "POST" || !size || size > 8192) return new Response(null, { status: 400 });
    const log = await request.json().catch(() => null);
    const validMs = n => Number.isSafeInteger(n) && n >= 0;
    if (!Array.isArray(log) || !log.length || log.length > 60 || !log.every(row =>
      row && Object.keys(row).length === 5 && validMs(row.turn) && validMs(row.ms) &&
      (row.search === null || validMs(row.search)) && ["easy", "normal", "advanced"].includes(row.level) &&
      ["start", "reuse", "uciok", "bestmove", "cancel", "invalid", "worker-error", "exception", "timeout"].includes(row.event)
    )) return new Response(null, { status: 400 });
    // Slower requests must not overwrite later turns.
    if (!previous || previous.length < log.length) {
      await this.storage.put("log", log);
      await this.storage.setAlarm(Date.now() + 86400000);
    }
    return new Response(null, { status: 204 });
  }

  async alarm() {
    await this.storage.deleteAll();
  }
}

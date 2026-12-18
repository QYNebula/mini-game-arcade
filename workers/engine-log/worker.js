const site = "https://qynebula.github.io";
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && request.headers.get("Origin") !== site) return new Response(null, { status: 403 });
    if (!/^\/engine-log\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(url.pathname)) return new Response(null, {status:404});
    const store = env.ENGINE_LOG;
    const result = await store.get(store.idFromName(url.pathname)).fetch(request);
    const response = new Response(result.body, result);
    response.headers.set("Access-Control-Allow-Origin", site);
    return response;
  }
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

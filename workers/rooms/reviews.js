// This namespace contains game data only. No public read/list route.
import { DurableObject } from "cloudflare:workers";
import { validBatch } from "./review-format.js";
const store = (env) => env.REVIEWS.getByName("tycoon-v1");
const day = 86400000;
const ok = () => new Response(null, { status: 204 });
export async function collectOnline(env, data) {
  const body = JSON.stringify(data);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await store(env).fetch("https://review/online", { method: "POST", body });
      if (response.ok) return;
    } catch {
      /* Retrying the same revision range is idempotent. */
    }
  }
  throw Error("review unavailable");
}
export async function collectLocal(request, env, data) {
  if (!request.headers.get("Origin") || !validBatch(data)) return new Response(null, { status: 400 });
  if (
    env.REVIEW_LIMIT &&
    !(await env.REVIEW_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "local" })).success
  )
    return new Response(null, { status: 429 });
  return store(env).fetch("https://review/local", { method: "POST", body: JSON.stringify(data) });
}
export async function readReviews(request, env) {
  const secret = env.TYCOON_REVIEW_TOKEN;
  const encode = (s) => new TextEncoder().encode(s);
  const header = request.headers.get("Authorization") || "";
  if (
    !secret ||
    header.length !== secret.length + 7 ||
    !/^[\x20-\x7e]+$/.test(header) ||
    !crypto.subtle.timingSafeEqual(encode(header), encode("Bearer " + secret))
  )
    return new Response(null, { status: 403 });
  return store(env).fetch("https://review/read" + new URL(request.url).search);
}
export class TycoonReviews extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS games (
      game TEXT PRIMARY KEY, room TEXT, edition INTEGER, humans TEXT, created INTEGER,
      updated INTEGER, revision INTEGER, round INTEGER, winner INTEGER);
      CREATE INDEX IF NOT EXISTS activity ON games(updated);
      CREATE TABLE IF NOT EXISTS parts(game TEXT, first INTEGER, last INTEGER, data TEXT,
        PRIMARY KEY(game,first), FOREIGN KEY(game) REFERENCES games(game) ON DELETE CASCADE);`);
    // Edition 3 starts a fresh balance sample. Cascades to the matching event batches only.
    this.sql.exec("DELETE FROM games WHERE edition < 3");
  }
  async fetch(req) {
    const url = new URL(req.url),
      p = url.searchParams;
    const now = Date.now();
    if (url.pathname === "/read") {
      const game = p.get("game"),
        room = p.get("room");
      if (!game) {
        const local = p.get("local");
        if (local && /^[0-9a-f]{8}$/.test(local))
          return Response.json(
            this.sql
              .exec(
                "SELECT * FROM games WHERE updated>? AND game GLOB ? ORDER BY updated DESC LIMIT 100",
                now - 7 * day,
                "L-" + local + "*",
              )
              .toArray(),
          );
        return Response.json(
          this.sql
            .exec(
              "SELECT * FROM games WHERE updated>? AND (? IS NULL OR room=?) ORDER BY updated DESC LIMIT 100",
              now - 7 * day,
              room,
              room,
            )
            .toArray(),
        );
      }
      const meta = this.sql
        .exec("SELECT * FROM games WHERE game=? AND updated>?", game, now - 7 * day)
        .toArray()[0];
      if (!meta) return new Response(null, { status: 404 });
      const parts = this.sql
        .exec(
          "SELECT * FROM parts WHERE game=? AND first>? ORDER BY first LIMIT 50",
          game,
          Number(p.get("after") ?? -1),
        )
        .toArray();
      return Response.json({
        meta,
        events: parts.flatMap((x) => JSON.parse(x.data)),
        next: parts.length === 50 ? parts.at(-1).first : null,
      });
    }
    const { id, humans, edition, events, room } = await req.json();
    if (edition < 3) return new Response(null, { status: 400 });
    const local = url.pathname === "/local";
    const game = (local ? "L-" : "R-") + id;
    const last = events.at(-1);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        `INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(game) DO UPDATE SET updated=excluded.updated,revision=excluded.revision,
        round=excluded.round,winner=excluded.winner,edition=excluded.edition WHERE excluded.revision>games.revision`,
        game,
        local ? null : room,
        edition,
        JSON.stringify(humans),
        now,
        now,
        last.rev,
        last.round,
        last.winner,
      );
      this.sql.exec(
        `INSERT INTO parts VALUES(?,?,?,?) ON CONFLICT(game,first)
        DO UPDATE SET last=excluded.last,data=excluded.data WHERE excluded.last>parts.last`,
        game,
        events[0].rev,
        last.rev,
        JSON.stringify(events),
      );
    });
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now + 3600000);
    return ok();
  }
  async alarm() {
    this.sql.exec(
      "DELETE FROM games WHERE game IN (SELECT game FROM games WHERE updated<=? LIMIT 25)",
      Date.now() - 7 * day,
    );
    if (this.sql.exec("SELECT 1 FROM games LIMIT 1").toArray().length)
      await this.ctx.storage.setAlarm(Date.now() + 3600000);
  }
}

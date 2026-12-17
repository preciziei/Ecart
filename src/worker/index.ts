import { Hono } from "hono";
import { cors } from "hono/cors";
import type { LiveFeed } from "./live-feed";

export { LiveFeed } from "./live-feed";

const app = new Hono<{ Bindings: Env }>();

const feed = (env: Env) => env.LIVE_FEED.getByName("main") as unknown as DurableObjectStub<LiveFeed>;

// The Android app loads the UI from https://localhost (Capacitor) and calls this Worker cross-origin.
app.use(
  "/api/*",
  cors({ origin: ["https://localhost", "capacitor://localhost", "http://localhost"], maxAge: 86400 }),
);

app.onError((err, c) => {
  console.error(JSON.stringify({ msg: "request.failed", path: c.req.path, error: String(err) }));
  return c.json({ error: "upstream_unavailable", detail: String(err.message ?? err) }, 503);
});

app.get("/api/health", async (c) => {
  const h = await feed(c.env).health();
  return c.json(h, h.ok ? 200 : 503, { "Cache-Control": "no-store" });
});

app.get("/api/static", async (c) => {
  const s = await feed(c.env).staticBundle();
  const etag = `"${s.version}"`;
  // A versioned URL never changes content, so it can be cached forever.
  const immutable = c.req.query("v") === s.version;
  const headers = {
    ETag: etag,
    "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=60",
  };
  if (c.req.header("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(s.body, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
});

app.get("/api/live", async (c) => {
  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/live", c.req.url).toString());
  const inm = c.req.header("If-None-Match");
  const respond = (etag: string, body: string) => {
    const headers = { ETag: etag, "Cache-Control": "no-cache" };
    if (inm === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
  };

  // Short edge cache so a crowd of clients costs one Durable Object call per few seconds.
  const hit = await cache.match(cacheKey);
  if (hit) return respond(hit.headers.get("ETag") ?? "", await hit.text());

  const live = await feed(c.env).live();
  c.executionCtx.waitUntil(
    cache.put(
      cacheKey,
      new Response(live.body, {
        headers: { ETag: live.etag, "Cache-Control": "public, s-maxage=5", "Content-Type": "application/json" },
      }),
    ),
  );
  return respond(live.etag, live.body);
});

app.get("/api/stops/:id/arrivals", async (c) => {
  const res = await feed(c.env).arrivals(c.req.param("id"));
  return c.json(res, 200, { "Cache-Control": "no-cache" });
});

app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      feed(env)
        .refreshStatic()
        .then((r) => console.log(JSON.stringify({ msg: "cron.static_refresh", version: r.version })))
        .catch((err) => console.error(JSON.stringify({ msg: "cron.static_refresh_failed", error: String(err) }))),
    );
  },
} satisfies ExportedHandler<Env>;

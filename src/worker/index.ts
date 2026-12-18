import { Hono } from "hono";
import { cors } from "hono/cors";
import { IASI_BBOX, allowGeocode, parsePhoton, type RateSlot } from "./geocode";
import type { LiveFeed } from "./live-feed";

export { LiveFeed } from "./live-feed";

const app = new Hono<{ Bindings: Env }>();

const feed = (env: Env) => env.LIVE_FEED.getByName("main") as unknown as DurableObjectStub<LiveFeed>;

const GEO_HITS = new Map<string, RateSlot>();
const GEO_UA = "Ecart/1.0 (public transport; +https://github.com/preciziei/Ecart)";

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

app.get("/api/geocode", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (q.length < 2 || q.length > 80) return c.json({ results: [] });
  const ip = c.req.header("CF-Connecting-IP") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!allowGeocode(ip, Date.now(), GEO_HITS)) {
    return c.json({ error: "rate_limited", results: [] }, 429);
  }
  const lat = Number(c.req.query("lat"));
  const lon = Number(c.req.query("lon"));
  const bias = Number.isFinite(lat) && Number.isFinite(lon);
  const cache = caches.default;
  const keyUrl = new URL("https://ecart.internal/geocode");
  keyUrl.searchParams.set("q", q.toLowerCase());
  if (bias) {
    keyUrl.searchParams.set("lat", lat.toFixed(2));
    keyUrl.searchParams.set("lon", lon.toFixed(2));
  }
  const cacheKey = new Request(keyUrl.toString());
  const cached = await cache.match(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" },
    });
  }

  const photon = new URL("https://photon.komoot.io/api/");
  photon.searchParams.set("q", q);
  photon.searchParams.set("limit", "8");
  photon.searchParams.set("lang", "ro");
  photon.searchParams.set("bbox", `${IASI_BBOX.minLon},${IASI_BBOX.minLat},${IASI_BBOX.maxLon},${IASI_BBOX.maxLat}`);
  if (bias) {
    photon.searchParams.set("lat", String(lat));
    photon.searchParams.set("lon", String(lon));
  }
  let results;
  try {
    const res = await fetch(photon, { headers: { "User-Agent": GEO_UA, Accept: "application/json" } });
    if (!res.ok) {
      console.error(JSON.stringify({ msg: "geocode.upstream", status: res.status }));
      return c.json({ error: "upstream_unavailable", results: [] }, 502);
    }
    results = parsePhoton(await res.json());
  } catch (err) {
    console.error(JSON.stringify({ msg: "geocode.failed", error: String(err) }));
    return c.json({ error: "upstream_unavailable", results: [] }, 502);
  }
  const body = JSON.stringify({ results });
  try {
    await cache.put(
      cacheKey,
      new Response(body, { headers: { "Cache-Control": "public, max-age=86400", "Content-Type": "application/json" } }),
    );
  } catch (err) {
    console.error(JSON.stringify({ msg: "geocode.cache_failed", error: String(err) }));
  }
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" } });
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

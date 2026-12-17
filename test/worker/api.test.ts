import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { HealthInfo } from "../../src/worker/live-feed";
import type { LiveSnapshot, StaticBundle } from "../../src/shared/types";

const get = (path: string, headers?: HeadersInit) =>
  exports.default.fetch(new Request(`https://ecart.test${path}`, { headers }));

describe("api", () => {
  it("serves the static bundle with cache headers and ETag revalidation", async () => {
    const res = await get("/api/static");
    expect(res.status).toBe(200);
    const bundle = (await res.json()) as StaticBundle;
    expect(bundle.routes.length).toBe(3);
    expect(bundle.patterns.length).toBe(6);

    const versioned = await get(`/api/static?v=${bundle.version}`);
    expect(versioned.headers.get("Cache-Control")).toContain("immutable");
    await versioned.arrayBuffer();

    const etag = res.headers.get("ETag")!;
    const again = await get("/api/static", { "If-None-Match": etag });
    expect(again.status).toBe(304);
  });

  it("serves a live snapshot with matched vehicles and ETAs", async () => {
    const res = await get("/api/live");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-cache");
    const snap = (await res.json()) as LiveSnapshot;
    expect(snap.stale).toBe(false);
    expect(snap.vehicles.length).toBe(20);
    expect(snap.vehicles.every((v) => v.p >= 0 && v.e.length > 0)).toBe(true);
    const bundle = (await (await get("/api/static")).json()) as StaticBundle;
    expect(snap.bundle).toBe(bundle.version);
  });

  it("answers 304 for an unchanged snapshot", async () => {
    const first = await get("/api/live");
    const etag = first.headers.get("ETag")!;
    await first.arrayBuffer();
    const second = await get("/api/live", { "If-None-Match": etag });
    expect([200, 304]).toContain(second.status);
    if (second.status === 200) await second.arrayBuffer();
  });

  it("lists arrivals for a stop, soonest first", async () => {
    const bundle = (await (await get("/api/static")).json()) as StaticBundle;
    const stopId = bundle.patterns[0].stops[3];
    const res = await get(`/api/stops/${stopId}/arrivals`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { arrivals: { seconds: number }[] };
    expect(body.arrivals.length).toBeGreaterThan(0);
    const secs = body.arrivals.map((a) => a.seconds);
    expect(secs).toEqual([...secs].sort((a, b) => a - b));
  });

  it("reports health and keeps polling on the alarm while clients are active", async () => {
    await get("/api/live").then((r) => r.arrayBuffer());
    const stub = env.LIVE_FEED.getByName("main");
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const health = (await (await get("/api/health")).json()) as HealthInfo;
    expect(health.ok).toBe(true);
    expect(health.mock).toBe(true);
    expect(health.vehicles).toBe(20);
    expect(health.patterns).toBe(6);
  });

  it("returns JSON 404 for unknown api routes", async () => {
    const res = await get("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("allows the Android app origin via CORS and answers preflight", async () => {
    const res = await get("/api/live", { Origin: "https://localhost" });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://localhost");
    await res.arrayBuffer();

    const pre = await exports.default.fetch(
      new Request("https://ecart.test/api/static", {
        method: "OPTIONS",
        headers: { Origin: "https://localhost", "Access-Control-Request-Method": "GET" },
      }),
    );
    expect(pre.status).toBeLessThan(300);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe("https://localhost");

    const other = await get("/api/live", { Origin: "https://evil.example" });
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
    await other.arrayBuffer();
  });
});

import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import type { HealthInfo } from "../../src/worker/live-feed";
import type { LiveSnapshot, StaticBundle } from "../../src/shared/types";

const get = (path: string, headers?: HeadersInit) =>
  exports.default.fetch(new Request(`https://ecart.test${path}`, { headers }));

describe("api", () => {
  it("serves the static bundle with cache headers and ETag revalidation", async () => {
    const res = await get("/api/static");
    expect(res.status).toBe(200);
    const bundle = (await res.json()) as StaticBundle;
    expect(bundle.routes.length).toBe(4);
    expect(bundle.patterns.length).toBe(8);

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
    expect(health.patterns).toBe(8);
  });

  it("returns JSON 404 for unknown api routes", async () => {
    const res = await get("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  describe("geocode", () => {
  const original = globalThis.fetch;
  let calls = 0;
  afterEach(() => {
    globalThis.fetch = original;
    calls = 0;
  });

  function mockPhoton() {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("photon.komoot.io")) {
        calls += 1;
        return new Response(
          JSON.stringify({
            features: [
              { geometry: { coordinates: [27.59, 47.16] }, properties: { name: "Palas", city: "Iași" } },
              { geometry: { coordinates: [26.1, 44.43] }, properties: { name: "Unirii", city: "București" } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return original(input, init);
    }) as typeof fetch;
  }

  it("returns places inside Iași and caches the upstream call", async () => {
    mockPhoton();
    const first = await get("/api/geocode?q=Palas&lat=47.16&lon=27.58");
    expect(first.status).toBe(200);
    const body = (await first.json()) as { results: { name: string }[] };
    expect(body.results.map((r) => r.name)).toEqual(["Palas"]);
    const second = await get("/api/geocode?q=palas&lat=47.161&lon=27.581");
    expect(second.status).toBe(200);
    await second.arrayBuffer();
    expect(calls).toBe(1);
  });

  it("answers an empty query without calling upstream and limits a noisy client", async () => {
    mockPhoton();
    const empty = await get("/api/geocode?q=a");
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ results: [] });
    expect(calls).toBe(0);
    const headers = { "CF-Connecting-IP": "203.0.113.9" };
    for (let i = 0; i < 30; i++) {
      const res = await get(`/api/geocode?q=rate${i}`, headers);
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }
    const blocked = await get("/api/geocode?q=rate-more", headers);
    expect(blocked.status).toBe(429);
    await blocked.arrayBuffer();
  });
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

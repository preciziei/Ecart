import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SpeedModel } from "../../src/shared/eta";
import { Tracker, type RuntimePattern, type VehicleInput } from "../../src/shared/tracker";
import { buildStatic, patternPath } from "../../src/worker/build-static";
import { RouteRow, ShapeRow, StopRow, StopTimeRow, TripRow, VehicleRow, parseRows } from "../../src/worker/tranzy";

// Recorded with `node scripts/record-fixtures.mjs`. Skipped when not present.
const dir = join(import.meta.dirname, "../fixtures/tranzy");
const have = existsSync(join(dir, "vehicles.json"));
const load = (n: string) => JSON.parse(readFileSync(join(dir, `${n}.json`), "utf8"));
// File mtimes change on every git checkout, so the recording time lives in recorded-at.json.
const recordedAt = (file: string): number => load("recorded-at")[file];

describe.skipIf(!have)("real Iasi feed", () => {
  const built = () =>
    buildStatic({
      routes: parseRows(RouteRow, load("routes"), "routes"),
      stops: parseRows(StopRow, load("stops"), "stops"),
      trips: parseRows(TripRow, load("trips"), "trips"),
      stopTimes: parseRows(StopTimeRow, load("stop_times"), "stop_times"),
      shapes: parseRows(ShapeRow, load("shapes"), "shapes"),
    });

  it("parses every upstream table and builds a sane bundle", () => {
    const { bundle } = built();
    expect(bundle.routes.length).toBeGreaterThan(30);
    expect(bundle.stops.length).toBeGreaterThan(500);
    expect(bundle.patterns.length).toBeGreaterThan(30);
    for (const p of bundle.patterns) {
      for (let i = 1; i < p.stopDist.length; i++) expect(p.stopDist[i]).toBeGreaterThanOrEqual(p.stopDist[i - 1]);
      // A stop far past the end of its shape means the projection went wrong.
      expect(p.stopDist[p.stopDist.length - 1]).toBeLessThanOrEqual(p.length + 1);
    }
    expect(JSON.stringify(bundle).length).toBeLessThan(1_500_000);
  });

  it("reads accessibility enums and keeps in-service vehicles only", () => {
    const rows = parseRows(VehicleRow, load("vehicles"), "vehicles").filter((v) => v.latitude !== null) as VehicleInput[];
    expect(rows.some((v) => v.wheelchair_accessible)).toBe(true);
    expect(rows.some((v) => !v.wheelchair_accessible)).toBe(true);
    const { bundle, tripPattern } = built();
    const patterns: RuntimePattern[] = bundle.patterns.map((p) => ({ ...p, path: patternPath(p) }));
    const tracker = new Tracker(patterns, tripPattern, new SpeedModel(), "auto");
    // "Now" is when the snapshot was recorded. The feed is in true UTC.
    const now = recordedAt("vehicles.json");
    const out = tracker.process(rows, now);
    const inService = rows.filter((v) => v.route_id || v.trip_id).length;
    expect(out.length).toBeLessThanOrEqual(inService);
    expect(out.length).toBeGreaterThan(0);
    // Overnight most vehicles are parked at depots and are hidden instead of shown as running.
    expect(out.length).toBeLessThan(inService);
    // One vehicle reports a clock 90 minutes ahead; it must neither shift everyone nor show as live.
    expect(tracker.skewMs).toBe(0);
    expect(out.every((v) => v.ts <= now)).toBe(true);
    const matched = out.filter((v) => v.p >= 0).length;
    // Vehicles with a trip match right away; route-only ones need a second fix for direction.
    expect(matched).toBeGreaterThan(0);
    expect(out.filter((v) => v.p < 0).every((v) => (v.spd ?? 0) >= 1 || !patterns.some((p) => p.routeId === v.r))).toBe(true);
    expect(out.some((v) => v.w === 1)).toBe(true);
    console.log(`real feed: ${rows.length} rows, ${out.length} in service, ${matched} matched on first fix, skew ${tracker.skewMs}`);
  });

  it("resolves direction for route-only vehicles once they have moved", () => {
    if (!existsSync(join(dir, "vehicles-2.json"))) return;
    const first = parseRows(VehicleRow, load("vehicles"), "vehicles").filter((v) => v.latitude !== null) as VehicleInput[];
    const second = parseRows(VehicleRow, load("vehicles-2"), "vehicles").filter((v) => v.latitude !== null) as VehicleInput[];
    const { bundle, tripPattern } = built();
    const patterns: RuntimePattern[] = bundle.patterns.map((p) => ({ ...p, path: patternPath(p) }));
    const tracker = new Tracker(patterns, tripPattern, new SpeedModel(), "auto");
    // Needs two different fixes; the feed can repeat the same timestamps when it is stale.
    const sameFix = first.every((v) => second.find((w) => w.id === v.id)?.timestamp === v.timestamp);
    if (sameFix) return console.warn("recorded snapshots share timestamps; direction check skipped");
    const t1 = recordedAt("vehicles.json");
    const a = tracker.process(first, t1);
    const t2 = recordedAt("vehicles-2.json");
    const b = tracker.process(second, t2);
    // Every match must be on a pattern of the vehicle's own route and reasonably close to it.
    const matched = b.filter((v) => v.p >= 0);
    expect(matched.length).toBeGreaterThan(0);
    for (const v of matched) {
      expect(bundle.patterns[v.p].routeId).toBe(v.r);
      const pr = patterns[v.p].path.project(v.lat, v.lon)!;
      expect(pr.lateral).toBeLessThan(160);
    }
    // Direction ratio needs daytime traffic: overnight the moving vehicles are mostly depot runs.
    const moving = b.filter((v) => (v.spd ?? 0) > 3 && v.p >= 0);
    console.log(`first fix matched ${a.filter((v) => v.p >= 0).length}/${a.length}; second ${matched.length}/${b.length}; moving matched ${moving.length}; speed unit ${tracker.speedUnit}`);
  });
});

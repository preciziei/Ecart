import { describe, expect, it } from "vitest";
import { SpeedModel } from "../../src/shared/eta";
import { Tracker, type RuntimePattern, type VehicleInput } from "../../src/shared/tracker";
import { arrivalsForStop } from "../../src/shared/arrivals";
import { decodePolyline } from "../../src/shared/geo";
import { buildStatic, patternPath } from "../../src/worker/build-static";
import { mockTranzy, mockVehicles } from "../../src/worker/mock";
import {
  RouteRow,
  ShapeRow,
  StopRow,
  StopTimeRow,
  TripRow,
  VehicleRow,
  parseRows,
  UpstreamError,
} from "../../src/worker/tranzy";

function build() {
  return buildStatic({
    routes: parseRows(RouteRow, mockTranzy("/routes"), "routes"),
    stops: parseRows(StopRow, mockTranzy("/stops"), "stops"),
    trips: parseRows(TripRow, mockTranzy("/trips"), "trips"),
    stopTimes: parseRows(StopTimeRow, mockTranzy("/stop_times"), "stop_times"),
    shapes: parseRows(ShapeRow, mockTranzy("/shapes"), "shapes"),
  });
}

function tracker(unit: "auto" | "kmh" | "ms" = "kmh") {
  const { bundle, tripPattern } = build();
  const patterns: RuntimePattern[] = bundle.patterns.map((p) => ({ ...p, path: patternPath(p) }));
  return { bundle, tracker: new Tracker(patterns, tripPattern, new SpeedModel(), unit) };
}

const rows = (now: number) => parseRows(VehicleRow, mockVehicles(now), "vehicles") as VehicleInput[];

describe("static bundle", () => {
  it("builds patterns with monotonic stop distances and decodable shapes", () => {
    const { bundle, tripPattern } = build();
    expect(bundle.routes.map((r) => r.short)).toEqual(["1", "9", "28", "50"]);
    expect(bundle.patterns).toHaveLength(8);
    expect(Object.keys(tripPattern)).toHaveLength(8);
    for (const p of bundle.patterns) {
      expect(p.stops.length).toBe(p.stopDist.length);
      for (let i = 1; i < p.stopDist.length; i++) expect(p.stopDist[i]).toBeGreaterThanOrEqual(p.stopDist[i - 1]);
      expect(p.stopDist[p.stopDist.length - 1]).toBeLessThanOrEqual(p.length + 1);
      expect(decodePolyline(p.shape).length).toBeGreaterThan(10);
    }
  });

  it("has a stable version for identical input", () => {
    expect(build().bundle.version).toBe(build().bundle.version);
  });
});

describe("upstream validation", () => {
  it("drops a few bad rows but rejects a broken response", () => {
    const good = { stop_id: 1, stop_name: "A", stop_lat: "47.1", stop_lon: 27.5 };
    expect(parseRows(StopRow, [good, { nope: true }, good, good, good, good, good, good, good, good, good], "stops")).toHaveLength(10);
    expect(() => parseRows(StopRow, [{ nope: 1 }, { nope: 2 }], "stops")).toThrow(UpstreamError);
    expect(() => parseRows(StopRow, { error: "quota" }, "stops")).toThrow(UpstreamError);
  });

  it("coerces numeric ids and flags", () => {
    const [v] = parseRows(
      VehicleRow,
      [{ id: 7, latitude: "47.1", longitude: "27.5", route_id: 28, trip_id: 3, wheelchair_accessible: 1, speed: null }],
      "vehicles",
    );
    expect(v.id).toBe("7");
    expect(v.route_id).toBe("28");
    expect(v.wheelchair_accessible).toBe(true);
    expect(v.speed).toBeNull();
  });
});

describe("tracker", () => {
  const t0 = Date.UTC(2026, 11, 17, 10, 0, 0);

  it("matches vehicles to patterns and produces ordered ETAs", () => {
    const { tracker: tr } = tracker();
    const out = tr.process(rows(t0 + 5_000), t0 + 5_000);
    expect(out).toHaveLength(20);
    for (const v of out) {
      expect(v.p).toBeGreaterThanOrEqual(0);
      expect(v.d).toBeGreaterThanOrEqual(0);
      expect(v.e.length).toBeGreaterThan(0);
      for (let i = 1; i < v.e.length; i++) expect(v.e[i]).toBeGreaterThan(v.e[i - 1]);
    }
  });

  it("learns speeds over time and ETA tracks reality", () => {
    const { tracker: tr, bundle } = tracker();
    let now = t0;
    let last = tr.process(rows(now), now);
    for (let i = 0; i < 60; i++) {
      now += 20_000;
      last = tr.process(rows(now), now);
    }
    expect(tr.model.size).toBeGreaterThan(20);
    // Pick a vehicle and compare its ETA to the actual time it needs to arrive.
    const v = last.find((x) => x.r === "28" && x.e.length > 3)!;
    const target = bundle.patterns[v.p].stops[v.ni + 2];
    const predicted = v.e[2];
    let reached = -1;
    for (let s = 20; s <= 1800 && reached < 0; s += 20) {
      const later = tr.process(rows(now + s * 1000), now + s * 1000);
      const same = later.find((x) => x.id === v.id)!;
      const arr = arrivalsForStop(target, [same], bundle.patterns, now + s * 1000);
      if (same.p === v.p && same.ni > v.ni + 2) reached = s;
      void arr;
    }
    expect(reached).toBeGreaterThan(0);
    // Within 40% or 60s of the truth, which is generous for a toy model with dwell time.
    expect(Math.abs(reached - predicted)).toBeLessThan(Math.max(60, predicted * 0.4));
  });

  it("converts speed units, auto-detecting m/s feeds", () => {
    const { tracker: tr } = tracker("auto");
    let now = t0;
    // Feed reports m/s: rewrite the mock's km/h values.
    for (let i = 0; i < 80; i++) {
      now += 20_000;
      tr.process(rows(now).map((r) => ({ ...r, speed: r.speed == null ? null : r.speed / 3.6 })), now);
    }
    expect(tr.speedUnit).toBe("ms");
    const { tracker: tk } = tracker("auto");
    now = t0;
    for (let i = 0; i < 80; i++) {
      now += 20_000;
      tk.process(rows(now), now);
    }
    expect(tk.speedUnit).toBe("kmh");
  });

  it("corrects whole-hour timestamp offsets and drops stale vehicles", () => {
    const { tracker: tr } = tracker();
    const now = t0;
    const local = rows(now).map((r) => ({ ...r, timestamp: new Date(Date.parse(r.timestamp) + 2 * 3_600_000).toISOString() }));
    const out = tr.process(local, now);
    expect(tr.skewMs).toBe(-2 * 3_600_000);
    expect(out.length).toBe(20);
    const old = rows(now).map((r) => ({ ...r, timestamp: new Date(now - 10 * 60_000).toISOString() }));
    expect(tracker().tracker.process(old, now)).toHaveLength(0);
  });

  it("never lets progress go backwards on small GPS jitter", () => {
    const { tracker: tr } = tracker();
    const [first] = rows(t0);
    const a = tr.process([first], t0)[0];
    const b = tr.process([{ ...first, timestamp: new Date(t0 + 20_000).toISOString(), latitude: first.latitude - 0.00005 }], t0 + 20_000)[0];
    expect(b.d).toBeGreaterThanOrEqual(a.d - 1);
  });
});

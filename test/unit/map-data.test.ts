import { describe, expect, it } from "vitest";
import { patternShape, type TransitIndex } from "../../src/app/data";
import { markerRank, routeFeatures, routeFramePoints, stationFeatures, stopFeatures, vehicleFramePoints, vehicleProps, visibleRouteSet } from "../../src/app/map-data";
import { encodePolyline } from "../../src/shared/geo";
import type { LiveVehicle, PatternInfo, RouteInfo, StaticBundle, StopInfo } from "../../src/shared/types";

function stop(id: string, lat: number): StopInfo {
  return { id, name: id[0]!, lat, lon: 27.58 };
}

function pattern(id: number, dir: number, stops: string[], shape: string, routeId = "8"): PatternInfo {
  return {
    id,
    key: `${routeId}:${dir}:${id}`,
    routeId,
    dir,
    headsign: dir === 0 ? "North" : "South",
    stops,
    stopDist: stops.map((_, i) => i * 100),
    length: Math.max(0, stops.length - 1) * 100,
    shape,
  };
}

function index(stops: StopInfo[], patterns: PatternInfo[], routes: RouteInfo[]): TransitIndex {
  const patternsByRoute = new Map<string, PatternInfo[]>();
  for (const p of patterns) {
    const list = patternsByRoute.get(p.routeId);
    if (list) list.push(p);
    else patternsByRoute.set(p.routeId, [p]);
  }
  return {
    routes,
    routesById: new Map(routes.map((r) => [r.id, r])),
    stopsById: new Map(stops.map((s) => [s.id, s])),
    patterns,
    patternsByRoute,
    stopRoutes: new Map(),
    stopDest: new Map(),
    stations: [],
    stationsById: new Map(),
    stationOfStop: new Map(),
  };
}

const route = (id: string): RouteInfo => ({ id, short: id, long: id, color: "1565c0", type: 0 });

const hotIds = (idx: TransitIndex, routes: string[], pattern?: PatternInfo) =>
  stopFeatures(idx, new Set(routes), pattern)
    .features.filter((f) => f.properties?.hot === 1)
    .map((f) => String(f.properties?.id))
    .sort();

describe("vehicle direction on the map", () => {
  const stops = [stop("A-out", 47.16), stop("A-back", 47.1601), stop("B-out", 47.17), stop("B-back", 47.1701)];
  const out = pattern(0, 0, ["A-out", "B-out"], encodePolyline([[47.16, 27.58], [47.17, 27.59]]));
  const back = pattern(1, 1, ["B-back", "A-back"], encodePolyline([[47.17, 27.59], [47.16, 27.58]]));
  const idx = index(stops, [out, back], [route("8")]);
  const bundle: StaticBundle = { version: "t", generatedAt: 0, routes: idx.routes, stops, patterns: [out, back] };

  it("highlights one stop per station for the vehicle's direction", () => {
    expect(hotIds(idx, ["8"], out)).toEqual(["A-out", "B-out"]);
    expect(routeFeatures(bundle, idx, new Set(["8"]), out).features).toHaveLength(1);
  });

  it("highlights both directions when the vehicle is unmatched", () => {
    expect(hotIds(idx, ["8"])).toEqual(["A-back", "A-out", "B-back", "B-out"]);
    expect(routeFeatures(bundle, idx, new Set(["8"])).features).toHaveLength(2);
  });

  it("keeps the open line on the map when other lines are selected", () => {
    expect([...(visibleRouteSet(["1"], "8", undefined) ?? [])].sort()).toEqual(["1", "8"]);
    expect([...(visibleRouteSet(["1"], undefined, "8") ?? [])].sort()).toEqual(["1", "8"]);
  });

  it("keeps both directions of every other drawn route", () => {
    const extra = [stop("D-out", 47.3), stop("D-back", 47.3001)];
    const nineOut = pattern(2, 0, ["D-out"], encodePolyline([[47.3, 27.58], [47.31, 27.59]]), "9");
    const nineBack = pattern(3, 1, ["D-back"], encodePolyline([[47.31, 27.59], [47.3, 27.58]]), "9");
    const both = index([...stops, ...extra], [out, back, nineOut, nineBack], [route("8"), route("9")]);
    expect(hotIds(both, ["8", "9"], out)).toEqual(["A-out", "B-out", "D-back", "D-out"]);
  });
});

function veh(over: Partial<LiveVehicle> = {}): LiveVehicle {
  return {
    id: "v",
    label: "1",
    r: "8",
    p: 0,
    lat: 47.165,
    lon: 27.585,
    spd: 20,
    hdg: 0,
    ts: 0,
    d: 50,
    ni: 1,
    e: [30],
    q: 2,
    w: 0,
    b: 0,
    ...over,
  };
}

describe("camera frame points", () => {
  const stops = [stop("A", 47.16), stop("B", 47.17), stop("C", 47.18)];
  const shape = encodePolyline([
    [47.16, 27.58],
    [47.17, 27.59],
    [47.18, 27.6],
  ]);
  const pat = pattern(0, 0, ["A", "B", "C"], shape);
  const idx = index(stops, [pat], [route("8")]);

  it("frames the previous stop, the vehicle, and the next stop", () => {
    expect(vehicleFramePoints(veh({ ni: 1 }), pat, idx.stopsById)).toEqual([
      [27.585, 47.165],
      [27.58, 47.16],
      [27.58, 47.17],
    ]);
  });

  it("frames the vehicle and the next stop at the start of the route", () => {
    expect(vehicleFramePoints(veh({ ni: 0 }), pat, idx.stopsById)).toEqual([
      [27.585, 47.165],
      [27.58, 47.16],
    ]);
  });

  it("frames the vehicle and the previous stop after the last stop", () => {
    expect(vehicleFramePoints(veh({ ni: 3 }), pat, idx.stopsById)).toEqual([
      [27.585, 47.165],
      [27.58, 47.18],
    ]);
  });

  it("frames only the vehicle when it is unmatched", () => {
    const v = veh({ p: -1, ni: 1 });
    expect(vehicleFramePoints(v, pat, idx.stopsById)).toEqual([[27.585, 47.165]]);
    expect(vehicleFramePoints(v, undefined, idx.stopsById)).toEqual([[27.585, 47.165]]);
  });

  it("frames both shapes and only the vehicles on that route", () => {
    const back = pattern(1, 1, ["C", "A"], encodePolyline([[47.18, 27.6], [47.16, 27.58]]));
    const both = index(stops, [pat, back], [route("8")]);
    const bundle: StaticBundle = { version: "frame", generatedAt: 0, routes: both.routes, stops, patterns: [pat, back] };
    const mine = veh({ id: "on-route", lon: 27.7, lat: 47.2 });
    const other = veh({ id: "other", r: "9", lon: 28, lat: 48 });
    const shapePts = [pat, back].flatMap((p) => patternShape(bundle, p).map(([lat, lon]) => [lon, lat] as [number, number]));
    expect(routeFramePoints(bundle, both, "8", [mine, other])).toEqual([...shapePts, [27.7, 47.2]]);
  });
});

describe("station features", () => {
  it("includes every station and marks a single stop", () => {
    const idx = index([stop("A", 47.16), stop("B", 47.17)], [], []);
    idx.stations = [
      { id: "A", name: "A", lat: 47.16, lon: 27.58, stops: ["A"] },
      { id: "B", name: "Pair", lat: 47.17, lon: 27.58, stops: ["B", "C"] },
    ];
    const features = stationFeatures(idx).features;
    expect(features.map((f) => f.properties)).toEqual([
      { id: "A", name: "A", n: 1, sid: "A" },
      { id: "B", name: "Pair", n: 2, sid: "" },
    ]);
  });
});

describe("marker rank", () => {
  it("puts the open vehicle first and keeps everyone else stable", () => {
    expect(markerRank("v1", true)).toBe(0);
    const rank = markerRank("v1", false);
    expect(rank).toBe(markerRank("v1", false));
    expect(rank).toBeGreaterThan(0);
    expect(rank).toBeLessThanOrEqual(10000);
    expect(markerRank("v1", false)).not.toBe(markerRank("v2", false));

    const idx = index([], [], [route("8")]);
    const open = vehicleProps(veh({ id: "v1", r: "8" }), idx, 0, "v1");
    const other = vehicleProps(veh({ id: "v1", r: "8" }), idx, 0);
    expect(open.rank).toBe(0);
    expect(open.sel).toBe(1);
    expect(other.rank).toBe(rank);
    expect(other.badge).toBe("badge-1565c0");
  });
});

describe("vehicle blip kind", () => {
  it("marks trams for square blips and leaves buses and trolleybuses as circles", () => {
    const tram = { id: "1", short: "1", long: "1", color: "ec008c", type: 0 };
    const bus = { id: "28", short: "28", long: "28", color: "1565c0", type: 3 };
    const trolley = { id: "43", short: "43", long: "43", color: "00897b", type: 11 };
    const idx = index([], [], [tram, bus, trolley]);
    expect(vehicleProps(veh({ r: "1" }), idx, 0)).toMatchObject({ tram: 1, sq: "tram-ec008c", badge: "badge-ec008c" });
    expect(vehicleProps(veh({ r: "28" }), idx, 0)).toMatchObject({ tram: 0, sq: "", badge: "badge-1565c0" });
    expect(vehicleProps(veh({ r: "43" }), idx, 0)).toMatchObject({ tram: 0, sq: "" });
    expect(vehicleProps(veh({ r: "75" }), idx, 0)).toMatchObject({ tram: 0, sq: "" });
  });
});

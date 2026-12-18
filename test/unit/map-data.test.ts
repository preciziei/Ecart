import { describe, expect, it } from "vitest";
import type { TransitIndex } from "../../src/app/data";
import { routeFeatures, stopFeatures } from "../../src/app/map-data";
import { encodePolyline } from "../../src/shared/geo";
import type { PatternInfo, RouteInfo, StaticBundle, StopInfo } from "../../src/shared/types";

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

  it("keeps both directions of every other drawn route", () => {
    const extra = [stop("D-out", 47.3), stop("D-back", 47.3001)];
    const nineOut = pattern(2, 0, ["D-out"], encodePolyline([[47.3, 27.58], [47.31, 27.59]]), "9");
    const nineBack = pattern(3, 1, ["D-back"], encodePolyline([[47.31, 27.59], [47.3, 27.58]]), "9");
    const both = index([...stops, ...extra], [out, back, nineOut, nineBack], [route("8"), route("9")]);
    expect(hotIds(both, ["8", "9"], out)).toEqual(["A-out", "B-out", "D-back", "D-out"]);
  });
});

import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import type { LiveVehicle, PatternInfo, StaticBundle } from "../shared/types";
import { patternShape, type TransitIndex } from "./data";
import { hexToCss, isGarageRoute, isUnknownRoute, markerText, onColor, routeKind } from "./lib/format";

export const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

export interface Focus {
  vehicleId?: string;
  stopId?: string;
  lineId?: string;
}

/** Vehicles older than this look faded; the server already drops them after 5 minutes. */
export const FADE_AFTER_MS = 120_000;

export function visibleRouteSet(
  selected: readonly string[],
  lineId: string | undefined,
  vehicleRoute: string | undefined,
): Set<string> | null {
  if (selected.length) {
    const s = new Set(selected);
    if (lineId) s.add(lineId);
    if (vehicleRoute) s.add(vehicleRoute);
    return s;
  }
  if (lineId) return new Set([lineId]);
  if (vehicleRoute) return new Set([vehicleRoute]);
  return null; // null means: show everything
}

/** Lng/lat points that frame a vehicle between the stop it left and the stop it is approaching. */
export function vehicleFramePoints(
  vehicle: LiveVehicle,
  pattern: PatternInfo | undefined,
  stops: ReadonlyMap<string, { lat: number; lon: number }>,
): [number, number][] {
  const here: [number, number] = [vehicle.lon, vehicle.lat];
  if (!pattern || vehicle.p < 0) return [here];
  const prevId = vehicle.ni > 0 ? pattern.stops[vehicle.ni - 1] : undefined;
  const nextId = vehicle.ni >= 0 && vehicle.ni < pattern.stops.length ? pattern.stops[vehicle.ni] : undefined;
  const pts: [number, number][] = [here];
  for (const id of [prevId, nextId]) {
    if (!id) continue;
    const stop = stops.get(id);
    if (stop) pts.push([stop.lon, stop.lat]);
  }
  return pts;
}

/** Lng/lat points that frame a whole route: every pattern shape, plus vehicles currently on it. */
export function routeFramePoints(
  bundle: StaticBundle,
  index: TransitIndex,
  routeId: string,
  vehicles: readonly LiveVehicle[],
): [number, number][] {
  const pts: [number, number][] = [];
  for (const p of index.patternsByRoute.get(routeId) ?? []) {
    for (const [lat, lon] of patternShape(bundle, p)) pts.push([lon, lat]);
  }
  for (const v of vehicles) {
    if (v.r === routeId) pts.push([v.lon, v.lat]);
  }
  return pts;
}

/** Routes whose shapes and stops are drawn. */
export function drawnRoutes(
  selected: readonly string[],
  lineId: string | undefined,
  vehicleRoute: string | undefined,
): Set<string> {
  const s = new Set(selected);
  if (lineId) s.add(lineId);
  if (vehicleRoute) s.add(vehicleRoute);
  return s;
}

/** Patterns to draw for a route. A matched vehicle keeps only its own direction. */
function patternsFor(index: TransitIndex, rid: string, pattern?: PatternInfo): PatternInfo[] {
  if (pattern?.routeId === rid) return [pattern];
  return index.patternsByRoute.get(rid) ?? [];
}

export function routeFeatures(
  bundle: StaticBundle,
  index: TransitIndex,
  routes: Set<string>,
  pattern?: PatternInfo,
): FeatureCollection {
  const features: Feature<LineString>[] = [];
  const seen = new Set<string>();
  for (const rid of routes) {
    const route = index.routesById.get(rid);
    if (!route) continue;
    for (const p of patternsFor(index, rid, pattern)) {
      const k = `${rid}:${p.shape}`;
      if (seen.has(k)) continue;
      seen.add(k);
      features.push({
        type: "Feature",
        properties: { rid, color: hexToCss(route.color) },
        geometry: { type: "LineString", coordinates: patternShape(bundle, p).map(([lat, lon]) => [lon, lat]) },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

export function stopFeatures(index: TransitIndex, hotRoutes: Set<string>, pattern?: PatternInfo): FeatureCollection {
  const hot = new Set<string>();
  for (const rid of hotRoutes) {
    for (const p of patternsFor(index, rid, pattern)) for (const s of p.stops) hot.add(s);
  }
  const features: Feature<Point>[] = [];
  for (const s of index.stopsById.values()) {
    features.push({
      type: "Feature",
      properties: {
        id: s.id,
        name: s.name,
        hot: hot.has(s.id) ? 1 : 0,
        st: index.stationOfStop.get(s.id) ?? s.id,
        // Members in this stop's station. A station is one square until the map is close enough to split platforms.
        cn: index.stationsById.get(index.stationOfStop.get(s.id) ?? "")?.stops.length ?? 1,
      },
      geometry: { type: "Point", coordinates: [s.lon, s.lat] },
    });
  }
  return { type: "FeatureCollection", features };
}

/** One point per station. `n` is how many stops it groups; `sid` is that stop when there is only one. */
export function stationFeatures(index: TransitIndex): FeatureCollection {
  const features: Feature<Point>[] = [];
  for (const st of index.stations) {
    features.push({
      type: "Feature",
      properties: {
        id: st.id,
        name: st.name,
        n: st.stops.length,
        sid: st.stops.length === 1 ? st.stops[0] : "",
      },
      geometry: { type: "Point", coordinates: [st.lon, st.lat] },
    });
  }
  return { type: "FeatureCollection", features };
}

export interface VehicleProps {
  id: string;
  n: string;
  color: string;
  tc: string;
  badge: string;
  /** Square blip image for trams at city zoom. Empty for buses and trolleybuses. */
  sq: string;
  hdg: number;
  op: number;
  sel: number;
  /** 1 for trams, 0 for buses, trolleybuses, and vehicles with no route type. */
  tram: 0 | 1;
  /** Lower values are placed first, so they keep the numbered badge in a collision. */
  rank: number;
}

/**
 * Sort key for the badge symbol. The open vehicle is 0 so it is placed first and always
 * keeps its number. Everyone else gets a stable positive hash so the same neighbor wins
 * instead of the pair flickering as they move.
 */
export function markerRank(id: string, selected: boolean): number {
  if (selected) return 0;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return 1 + (h % 10000);
}

export function vehicleProps(v: LiveVehicle, index: TransitIndex, now: number, selectedId?: string): VehicleProps {
  const route = index.routesById.get(v.r);
  const garage = isGarageRoute(v.r, route?.short);
  const unknown = isUnknownRoute(v.r, route?.short);
  const color = hexToCss(garage || unknown ? "5f6368" : (route?.color ?? "5f6368"));
  const selected = v.id === selectedId;
  const tram = route && !garage && !unknown && routeKind(route) === "tram" ? 1 : 0;
  return {
    id: v.id,
    n: markerText(v.r, route?.short),
    color,
    tc: onColor(color),
    badge: `badge-${color.slice(1)}`,
    sq: tram ? `tram-${color.slice(1)}` : "",
    hdg: v.hdg,
    op: now - v.ts > FADE_AFTER_MS ? 0.45 : 1,
    sel: selected ? 1 : 0,
    tram,
    rank: markerRank(v.id, selected),
  };
}

/**
 * Circle with a heading triangle sitting above the disc.
 * The symbol rotates this image; the line number is drawn on top and stays upright.
 * Extra margin is even on every side so the disc stays on the vehicle.
 */
export function drawBadge(color: string): ImageData {
  const size = 88;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  // Solid white triangle, clearly off the disc, with a dark outline for both basemaps.
  ctx.beginPath();
  ctx.moveTo(cx, 2);
  ctx.lineTo(cx + 15, 18);
  ctx.lineTo(cx - 15, 18);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1a1a1a";
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

/** Colored square with a white stroke, used as the city-zoom tram blip. */
export function drawTramBlip(color: string): ImageData {
  const size = 32;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(2, 2, 28, 28);
  ctx.fillStyle = color;
  ctx.fillRect(5, 5, 22, 22);
  return ctx.getImageData(0, 0, size, size);
}

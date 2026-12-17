import { Path, dedupePoints, encodePolyline, decodePolyline } from "../shared/geo";
import type { PatternInfo, RouteInfo, StaticBundle, StopInfo } from "../shared/types";
import type { RouteRow, ShapeRow, StopRow, StopTimeRow, TripRow } from "./tranzy";

export interface StaticInput {
  routes: RouteRow[];
  stops: StopRow[];
  trips: TripRow[];
  stopTimes: StopTimeRow[];
  shapes: ShapeRow[];
}

export interface BuiltStatic {
  bundle: StaticBundle;
  /** trip_id -> pattern index. Server only. */
  tripPattern: Record<string, number>;
}

const q5 = (v: number) => Math.round(v * 1e5) / 1e5;

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function normColor(c: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  return m ? m[1].toLowerCase() : "";
}

const DEFAULT_COLORS: Record<number, string> = { 0: "d84315", 3: "1565c0", 11: "00796b" };

export function buildStatic(input: StaticInput, now = Date.now()): BuiltStatic {
  const routes: RouteInfo[] = input.routes
    .map((r) => ({
      id: r.route_id,
      short: r.route_short_name || r.route_id,
      long: r.route_long_name,
      color: normColor(r.route_color) || DEFAULT_COLORS[r.route_type ?? 3] || "1565c0",
      type: r.route_type ?? 3,
    }))
    .sort((a, b) => a.short.localeCompare(b.short, "en", { numeric: true }));
  const routeIds = new Set(routes.map((r) => r.id));

  const stopById = new Map(input.stops.map((s) => [s.stop_id, s] as const));

  // Shapes -> sorted, quantized point lists.
  const shapeRows = new Map<string, ShapeRow[]>();
  for (const row of input.shapes) {
    const list = shapeRows.get(row.shape_id);
    if (list) list.push(row);
    else shapeRows.set(row.shape_id, [row]);
  }
  const shapePts = new Map<string, [number, number][]>();
  for (const [sid, rows] of shapeRows) {
    rows.sort((a, b) => a.shape_pt_sequence - b.shape_pt_sequence);
    shapePts.set(sid, dedupePoints(rows.map((r) => [q5(r.shape_pt_lat), q5(r.shape_pt_lon)])));
  }

  // Stop sequences per trip.
  const seqByTrip = new Map<string, StopTimeRow[]>();
  for (const st of input.stopTimes) {
    const list = seqByTrip.get(st.trip_id);
    if (list) list.push(st);
    else seqByTrip.set(st.trip_id, [st]);
  }

  const patterns: PatternInfo[] = [];
  const tripPattern: Record<string, number> = {};
  const byKey = new Map<string, number>();
  const usedStops = new Set<string>();

  for (const trip of input.trips) {
    if (!routeIds.has(trip.route_id)) continue;
    const times = seqByTrip.get(trip.trip_id);
    if (!times || times.length < 2) continue;
    times.sort((a, b) => a.stop_sequence - b.stop_sequence);
    const stopIds = times.map((t) => t.stop_id).filter((sid) => stopById.has(sid));
    if (stopIds.length < 2) continue;
    const dir = trip.direction_id ?? 0;
    const sig = `${trip.route_id}:${dir}:${trip.shape_id}:${stopIds.length}:${stopIds[0]}:${stopIds[stopIds.length - 1]}`;
    const fullKey = `${sig}:${fnv1a(stopIds.join(","))}`;
    let idx = byKey.get(fullKey);
    if (idx === undefined) {
      idx = patterns.length;
      byKey.set(fullKey, idx);

      let pts = shapePts.get(trip.shape_id);
      if (!pts || pts.length < 2) {
        // No usable shape: fall back to a straight line through the stops.
        pts = dedupePoints(
          stopIds.map((sid) => {
            const s = stopById.get(sid)!;
            return [q5(s.stop_lat), q5(s.stop_lon)] as [number, number];
          }),
        );
      }
      const path = new Path(pts);
      // Stops are projected in order, never going backwards, so loops stay correct.
      const stopDist: number[] = [];
      let from = 0;
      for (const sid of stopIds) {
        const s = stopById.get(sid)!;
        const p = path.project(s.stop_lat, s.stop_lon, [Math.max(0, from - 30), Infinity]);
        const d = p ? Math.max(from, p.dist) : from;
        stopDist.push(Math.round(d));
        from = d;
        usedStops.add(sid);
      }
      patterns.push({
        id: idx,
        key: sig,
        routeId: trip.route_id,
        dir,
        headsign: trip.trip_headsign,
        stops: stopIds,
        stopDist,
        length: Math.round(path.length),
        shape: encodePolyline(pts),
      });
    }
    tripPattern[trip.trip_id] = idx;
  }

  const stops: StopInfo[] = [...usedStops].map((sid) => {
    const s = stopById.get(sid)!;
    return { id: sid, name: s.stop_name, lat: q5(s.stop_lat), lon: q5(s.stop_lon) };
  });

  const content = JSON.stringify({ routes, stops, patterns });
  const bundle: StaticBundle = { version: fnv1a(content) + content.length.toString(36), generatedAt: now, routes, stops, patterns };
  return { bundle, tripPattern };
}

/** Rebuild the runtime Path for a pattern from its encoded shape. */
export function patternPath(p: PatternInfo): Path {
  return new Path(decodePolyline(p.shape));
}

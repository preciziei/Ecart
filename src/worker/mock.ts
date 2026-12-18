import { Path } from "../shared/geo";

/**
 * Synthetic Tranzy feed for local development and tests, enabled with ALLOW_MOCK=1
 * when no TRANZY_API_KEY is set. The geometry is only roughly Iasi, not the real network.
 */

interface MockLine {
  id: string;
  short: string;
  long: string;
  color: string;
  type: number;
  waypoints: [number, number][];
  names: string[];
  vehicles: number;
  speedKmh: number;
}

const LINES: MockLine[] = [
  {
    id: "1",
    short: "1",
    long: "Dacia - Gara - Palas - Podu Rosu",
    color: "d84315",
    type: 0,
    waypoints: [
      [47.14, 27.553],
      [47.152, 27.567],
      [47.1622, 27.5806],
      [47.1585, 27.5867],
      [47.1565, 27.5976],
      [47.1553, 27.6205],
    ],
    names: ["Dacia", "Tudor Vladimirescu", "Gara Iasi", "Palas", "Piata Unirii", "Podu Rosu"],
    vehicles: 4,
    speedKmh: 24,
  },
  {
    id: "28",
    short: "28",
    long: "Copou - Universitate - Palas",
    color: "1565c0",
    type: 3,
    waypoints: [
      [47.1855, 27.565],
      [47.1795, 27.5688],
      [47.1745, 27.57],
      [47.1665, 27.5845],
      [47.1585, 27.5867],
    ],
    names: ["Copou", "Parcul Copou", "Universitate", "Piata Unirii", "Palas"],
    vehicles: 3,
    speedKmh: 19,
  },
  {
    id: "50",
    short: "50",
    long: "Tatarasi - Podu Rosu - Gara",
    color: "00796b",
    type: 11,
    waypoints: [
      [47.148, 27.61],
      [47.1553, 27.6205],
      [47.1565, 27.5976],
      [47.1585, 27.5867],
      [47.1622, 27.5806],
    ],
    names: ["Tatarasi", "Podu Rosu", "Piata Unirii", "Palas", "Gara Iasi"],
    vehicles: 3,
    speedKmh: 21,
  },
  {
    id: "9",
    short: "9",
    long: "Copou - Tatarasi",
    color: "6a1b9a",
    type: 0,
    waypoints: [
      [47.186, 27.57],
      [47.1585, 27.5867],
      [47.149, 27.615],
    ],
    names: ["Copou Nord", "Palas", "Tatarasi Nord"],
    vehicles: 0,
    speedKmh: 18,
  },
];

interface MockPattern {
  line: MockLine;
  dir: number;
  shapeId: string;
  tripId: string;
  path: Path;
  pts: [number, number][];
  stopIds: string[];
  headsign: string;
}

interface MockWorld {
  patterns: MockPattern[];
  stops: { stop_id: string; stop_name: string; stop_lat: number; stop_lon: number }[];
}

let world: MockWorld | null = null;

function densify(wp: [number, number][], stepM = 120): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < wp.length - 1; i++) {
    const [a, b] = [wp[i], wp[i + 1]];
    const len = new Path([a, b]).length;
    const n = Math.max(1, Math.round(len / stepM));
    for (let k = 0; k < n; k++) {
      out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
  }
  out.push(wp[wp.length - 1]);
  return out;
}

function getWorld(): MockWorld {
  if (world) return world;
  const patterns: MockPattern[] = [];
  const stops: MockWorld["stops"] = [];
  const stopIdx = new Map<string, string>();
  for (const line of LINES) {
    for (const dir of [0, 1]) {
      const wp = dir === 0 ? line.waypoints : [...line.waypoints].reverse();
      const names = dir === 0 ? line.names : [...line.names].reverse();
      const pts = densify(wp).map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5] as [number, number]);
      const path = new Path(pts);
      // A stop at every waypoint plus one halfway between waypoints.
      const stopIds: string[] = [];
      const addStop = (name: string, lat: number, lon: number) => {
        const key = `${name}@${lat.toFixed(3)},${lon.toFixed(3)}`;
        let sid = stopIdx.get(key);
        if (!sid) {
          sid = `s${stopIdx.size + 1}`;
          stopIdx.set(key, sid);
          stops.push({ stop_id: sid, stop_name: name, stop_lat: lat, stop_lon: lon });
        }
        stopIds.push(sid);
      };
      for (let i = 0; i < wp.length; i++) {
        addStop(names[i], wp[i][0], wp[i][1]);
        if (i < wp.length - 1) {
          addStop(
            `${names[i]} - ${names[i + 1]}`,
            Math.round(((wp[i][0] + wp[i + 1][0]) / 2) * 1e5) / 1e5,
            Math.round(((wp[i][1] + wp[i + 1][1]) / 2) * 1e5) / 1e5,
          );
        }
      }
      patterns.push({
        line,
        dir,
        shapeId: `sh-${line.id}-${dir}`,
        tripId: `t-${line.id}-${dir}`,
        path,
        pts,
        stopIds,
        headsign: names[names.length - 1],
      });
    }
  }
  world = { patterns, stops };
  return world;
}

export function mockTranzy(path: string): unknown {
  const w = getWorld();
  switch (path) {
    case "/routes":
      return LINES.map((l) => ({
        route_id: l.id,
        route_short_name: l.short,
        route_long_name: l.long,
        route_color: l.color,
        route_type: l.type,
      }));
    case "/stops":
      return w.stops;
    case "/trips":
      return w.patterns.map((p) => ({
        route_id: p.line.id,
        trip_id: p.tripId,
        trip_headsign: p.headsign,
        direction_id: p.dir,
        shape_id: p.shapeId,
      }));
    case "/stop_times":
      return w.patterns.flatMap((p) =>
        p.stopIds.map((sid, i) => ({ trip_id: p.tripId, stop_id: sid, stop_sequence: i + 1 })),
      );
    case "/shapes":
      return w.patterns.flatMap((p) =>
        p.pts.map((pt, i) => ({
          shape_id: p.shapeId,
          shape_pt_lat: pt[0],
          shape_pt_lon: pt[1],
          shape_pt_sequence: i + 1,
        })),
      );
    case "/vehicles":
      return mockVehicles(Date.now());
    default:
      throw new Error(`mock: unknown path ${path}`);
  }
}

export function mockVehicles(now: number) {
  const w = getWorld();
  // The feed updates every 20 s: position and timestamp share the same fix time.
  const fix = Math.floor(now / 20_000) * 20_000;
  const out: unknown[] = [];
  let n = 0;
  for (const p of w.patterns) {
    const len = p.path.length;
    for (let i = 0; i < p.line.vehicles; i++) {
      // Vehicles drift a little in speed so the speed model has something to learn.
      const wobble = 1 + 0.25 * Math.sin(fix / 40_000 + i + n);
      const speedMs = (p.line.speedKmh / 3.6) * wobble;
      const base = (fix / 1000) * (p.line.speedKmh / 3.6);
      const d = (base + (i * len) / p.line.vehicles) % len;
      const pos = p.path.pointAt(d);
      n++;
      out.push({
        id: `${p.line.id}${p.dir}${i}`,
        label: `IS-${p.line.short}${p.dir}${i}`,
        latitude: pos.lat,
        longitude: pos.lon,
        timestamp: new Date(fix).toISOString(),
        speed: Math.round(speedMs * 3.6 * 10) / 10,
        route_id: p.line.id,
        trip_id: p.tripId,
        wheelchair_accessible: i % 2 === 0,
        bike_accessible: false,
      });
    }
  }
  return out;
}

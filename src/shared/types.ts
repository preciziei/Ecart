/** Types shared by the Worker and the PWA. Keep this file dependency-free. */

export interface RouteInfo {
  id: string;
  /** Line number shown to riders, e.g. "28" or "TD1". */
  short: string;
  long: string;
  /** Hex color without '#', e.g. "1565c0". */
  color: string;
  /** GTFS route_type: 0 tram, 3 bus, 11 trolleybus. */
  type: number;
}

export interface StopInfo {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

/** One distinct stop sequence + shape for a route and direction. */
export interface PatternInfo {
  /** Index inside StaticBundle.patterns. Only stable within one bundle version. */
  id: number;
  /** Stable signature, used to persist learned speeds across bundle versions. */
  key: string;
  routeId: string;
  dir: number;
  headsign: string;
  stops: string[];
  /** Distance of each stop along the shape, in meters. Same length as `stops`. */
  stopDist: number[];
  /** Total shape length in meters. */
  length: number;
  /** Google encoded polyline (precision 5). */
  shape: string;
}

export interface StaticBundle {
  version: string;
  generatedAt: number;
  routes: RouteInfo[];
  stops: StopInfo[];
  patterns: PatternInfo[];
}

/** Quality of an ETA: 0 fallback speed, 1 learned per-route, 2 learned per-segment. */
export type EtaQuality = 0 | 1 | 2;

export interface LiveVehicle {
  id: string;
  label: string;
  /** Route id. */
  r: string;
  /** Pattern index, -1 when the vehicle could not be matched to a pattern. */
  p: number;
  lat: number;
  lon: number;
  /** Reported speed in km/h, null when unknown. */
  spd: number | null;
  /** Heading in degrees clockwise from north. */
  hdg: number;
  /** Timestamp of the GPS fix, ms since epoch. */
  ts: number;
  /** Meters traveled along the pattern, -1 when unmatched. */
  d: number;
  /** Index of the next stop in the pattern. */
  ni: number;
  /** Seconds until reaching stops ni, ni+1, ... */
  e: number[];
  /** ETA quality. */
  q: EtaQuality;
  /** 1 when wheelchair accessible. */
  w: 0 | 1;
  /** 1 when bikes are allowed. */
  b: 0 | 1;
}

export interface LiveSnapshot {
  /** Version of the static bundle this snapshot refers to. */
  bundle: string;
  /** When the server last got fresh data from upstream, ms since epoch. */
  at: number;
  /** True when the last upstream poll failed and this data is old. */
  stale: boolean;
  vehicles: LiveVehicle[];
}

export interface ArrivalInfo {
  vehicleId: string;
  label: string;
  routeId: string;
  patternId: number;
  seconds: number;
  quality: EtaQuality;
  /** Seconds since the vehicle's last GPS fix. */
  age: number;
}

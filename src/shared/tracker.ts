import { computeEtas, segmentAt, timeBucket, SpeedModel, MAX_MS } from "./eta";
import type { Path } from "./geo";
import { bearing, haversine } from "./geo";
import type { LiveVehicle, PatternInfo } from "./types";

export interface RuntimePattern extends PatternInfo {
  path: Path;
}

/** The subset of an upstream vehicle row the tracker needs. */
export interface VehicleInput {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  /** Raw speed as reported upstream. */
  speed: number | null;
  route_id: string;
  trip_id: string;
  wheelchair_accessible: boolean;
  bike_accessible: boolean;
}

export type SpeedUnit = "kmh" | "ms" | "auto";
/** How upstream timestamps are read: "utc" trusts them, "local" treats them as Bucharest time, "auto" detects. */
export type TimestampMode = "auto" | "utc" | "local";

interface VState {
  p: number;
  d: number;
  ts: number;
  lat: number;
  lon: number;
  hdg: number;
  seen: number;
}

/** Vehicles whose last fix is older than this are dropped. */
export const MAX_AGE_MS = 5 * 60_000;
const WINDOW_BACK = 150;
const WINDOW_AHEAD = 3000;
/** Farther than this from the shape means the vehicle is not on this pattern. */
const MAX_LATERAL = 150;
const GEOMETRY_MATCH_LATERAL = 60;
const UNIT_SAMPLES = 150;

const HAS_TZ = /(Z|[+-]\d{2}:?\d{2})$/i;

export function parseTimestamp(s: string, fallback: number): number {
  if (!s) return fallback;
  const iso = s.includes(" ") ? s.replace(" ", "T") : s;
  const t = Date.parse(HAS_TZ.test(iso) ? iso : `${iso}Z`);
  return Number.isFinite(t) ? t : fallback;
}

/** Europe/Bucharest offset from UTC at an instant: 2 h in winter, 3 h in summer. */
export function bucharestOffsetMs(ms: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(ms / 1000) * 1000;
}

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

/**
 * Turns raw vehicle fixes into LiveVehicles: matches them to a pattern, tracks
 * progress along the shape, learns segment speeds and computes ETAs.
 */
export class Tracker {
  private state = new Map<string, VState>();
  private byRoute = new Map<string, RuntimePattern[]>();
  private unitSum = { reported: 0, measured: 0, n: 0 };
  private detected: "kmh" | "ms" | null = null;
  /** Clock offset applied to upstream timestamps, ms. Non-zero only when feeds report local time. */
  skewMs = 0;

  constructor(
    readonly patterns: RuntimePattern[],
    readonly tripPattern: Record<string, number>,
    readonly model: SpeedModel,
    private unit: SpeedUnit = "auto",
    private tsMode: TimestampMode = "auto",
  ) {
    for (const p of patterns) {
      const list = this.byRoute.get(p.routeId);
      if (list) list.push(p);
      else this.byRoute.set(p.routeId, [p]);
    }
  }

  get speedUnit(): "kmh" | "ms" {
    if (this.unit !== "auto") return this.unit;
    return this.detected ?? "kmh";
  }

  /**
   * Match a vehicle that reports only a route (no trip) to one of the route's patterns.
   * Both directions run along the same streets, so the direction is decided from how the
   * vehicle moved since the previous fix. With no movement information and more than one
   * candidate, it stays unmatched until the next fix instead of guessing.
   */
  private matchByGeometry(
    routeId: string,
    lat: number,
    lon: number,
    prev: VState | undefined,
  ): { p: RuntimePattern; d: number } | null {
    const cands: { p: RuntimePattern; d: number; lateral: number }[] = [];
    for (const p of this.byRoute.get(routeId) ?? []) {
      const pr = p.path.project(lat, lon);
      if (pr && pr.lateral < GEOMETRY_MATCH_LATERAL) cands.push({ p, d: pr.dist, lateral: pr.lateral });
    }
    if (!cands.length) return null;
    const moved = prev && haversine(prev.lat, prev.lon, lat, lon) >= 15 ? bearing(prev.lat, prev.lon, lat, lon) : null;
    if (moved !== null) {
      let best: (typeof cands)[number] | null = null;
      let bestDiff = 90;
      for (const c of cands) {
        const b = c.p.path.pointAt(c.d).bearing;
        const diff = Math.abs(((b - moved + 540) % 360) - 180);
        if (diff < bestDiff || (diff === bestDiff && best && c.lateral < best.lateral)) {
          best = c;
          bestDiff = diff;
        }
      }
      return best;
    }
    // Stationary or first sight: only safe when every candidate is the same direction.
    const dirs = new Set(cands.map((c) => c.p.dir));
    if (dirs.size > 1) return null;
    cands.sort((x, y) => x.lateral - y.lateral);
    return cands[0];
  }

  process(rows: VehicleInput[], now: number): LiveVehicle[] {
    // Some feeds send Bucharest local time labelled as UTC, so fixes land hours in the future.
    // Only in-service vehicles vote: parked or retired ones keep ancient timestamps.
    const ahead = rows
      .filter((r) => r.route_id || r.trip_id)
      .map((r) => parseTimestamp(r.timestamp, now) - now)
      .filter((d) => Math.abs(d) < 12 * 3_600_000)
      .sort((x, y) => x - y);
    // Compare the freshest fixes, so a stale feed is still recognized as offset, not as live.
    // The 3rd newest ignores a lone vehicle with a bad clock.
    const hi = ahead.length >= 3 ? ahead[ahead.length - 3] : 0;
    const offset = bucharestOffsetMs(now);
    const detected = hi > 30 * 60_000 && hi < offset + 30 * 60_000;
    this.skewMs = this.tsMode === "local" ? -offset : this.tsMode === "utc" ? 0 : detected ? -offset : 0;

    const seen = new Set<string>();
    const out: LiveVehicle[] = [];
    const bucket = timeBucket(now);

    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const rawTs = parseTimestamp(r.timestamp, now) + this.skewMs;
      // A clock running ahead cannot be trusted: skip rather than show it as fresh.
      if (rawTs - now > 5 * 60_000) continue;
      const ts = Math.min(rawTs, now);
      if (now - ts > MAX_AGE_MS) continue;
      // No route and no trip: not in service, nothing useful to show.
      if (!r.route_id && !r.trip_id) continue;
      if (Math.abs(r.latitude) > 90 || Math.abs(r.longitude) > 180 || (r.latitude === 0 && r.longitude === 0)) continue;

      const prev = this.state.get(r.id);
      const advanced = !prev || ts > prev.ts;

      // 1. Choose the pattern.
      let pat: RuntimePattern | undefined;
      let fixedD: number | null = null;
      const pi = r.trip_id ? this.tripPattern[r.trip_id] : undefined;
      if (pi !== undefined) pat = this.patterns[pi];
      else if (
        prev &&
        prev.p >= 0 &&
        this.patterns[prev.p]?.routeId === r.route_id &&
        // At the terminus the vehicle turns around: re-match so it picks up the other direction.
        prev.d < this.patterns[prev.p].path.length - 150
      ) {
        pat = this.patterns[prev.p];
      }
      if (!pat && r.route_id) {
        const m = this.matchByGeometry(r.route_id, r.latitude, r.longitude, prev);
        if (m) {
          pat = m.p;
          fixedD = m.d;
        }
      }

      // 2. Project onto the shape, near the previous position when we have one.
      let d = -1;
      if (pat) {
        let pr = null;
        if (fixedD !== null) pr = { dist: fixedD, lateral: 0, seg: 0 };
        else if (prev && prev.p === pat.id) {
          pr = pat.path.project(r.latitude, r.longitude, [prev.d - WINDOW_BACK, prev.d + WINDOW_AHEAD]);
          if (!pr || pr.lateral > MAX_LATERAL) pr = pat.path.project(r.latitude, r.longitude);
        } else pr = pat.path.project(r.latitude, r.longitude);
        if (pr && pr.lateral <= MAX_LATERAL) {
          d = pr.dist;
          // GPS jitter must not move the vehicle backwards.
          if (prev && prev.p === pat.id && d < prev.d && prev.d - d < 60) d = prev.d;
        }
      }
      const matched = pat !== undefined && d >= 0;
      // Standing still away from every shape of its own route: parked at a depot, not in service.
      if (!matched && (r.speed ?? 0) < 1 && this.byRoute.has(r.route_id)) continue;
      const pid = matched ? pat!.id : -1;

      // 3. Learn from the movement since the last fix.
      if (matched && prev && prev.p === pid && ts > prev.ts) {
        const dt = (ts - prev.ts) / 1000;
        const dd = d - prev.d;
        if (dt >= 8 && dt <= 180 && dd >= 5) {
          const ms = dd / dt;
          if (ms <= MAX_MS) {
            const seg = segmentAt(pat!.stopDist, (d + prev.d) / 2);
            this.model.observe(pat!.key, pat!.routeId, seg, bucket, ms);
            if (r.speed && r.speed > 0.5 && ms > 0.5 && this.detected === null && this.unit === "auto") {
              this.unitSum.reported += r.speed;
              this.unitSum.measured += ms;
              if (++this.unitSum.n >= UNIT_SAMPLES) {
                // Ratio ~3.6 means upstream reports km/h, ~1 means m/s.
                this.detected = this.unitSum.reported / this.unitSum.measured > 2.2 ? "kmh" : "ms";
              }
            }
          }
        }
      }

      // 4. Heading.
      let hdg = prev?.hdg ?? 0;
      if (matched) hdg = pat!.path.pointAt(d).bearing;
      else if (prev && haversine(prev.lat, prev.lon, r.latitude, r.longitude) > 5) {
        hdg = bearing(prev.lat, prev.lon, r.latitude, r.longitude);
      }

      // 5. ETAs.
      let ni = 0;
      let e: number[] = [];
      let q: 0 | 1 | 2 = 0;
      if (matched) ({ ni, e, q } = computeEtas(pat!, d, this.model, bucket));

      if (advanced) {
        this.state.set(r.id, { p: pid, d, ts, lat: r.latitude, lon: r.longitude, hdg, seen: now });
      } else if (prev) prev.seen = now;

      const unitFactor = this.speedUnit === "ms" ? 3.6 : 1;
      out.push({
        id: r.id,
        label: r.label || r.id,
        r: r.route_id || (pat?.routeId ?? ""),
        p: pid,
        lat: round5(r.latitude),
        lon: round5(r.longitude),
        spd: r.speed == null ? null : Math.round(r.speed * unitFactor * 10) / 10,
        hdg: Math.round(hdg),
        ts,
        d: matched ? Math.round(d) : -1,
        ni,
        e,
        q,
        w: r.wheelchair_accessible ? 1 : 0,
        b: r.bike_accessible ? 1 : 0,
      });
    }

    for (const [id, s] of this.state) if (now - s.seen > 10 * 60_000) this.state.delete(id);
    return out;
  }
}

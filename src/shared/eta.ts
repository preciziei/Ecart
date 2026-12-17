import type { EtaQuality } from "./types";

/** Time spent standing at each intermediate stop, seconds. */
export const DWELL_S = 20;
/** Used when nothing has been learned yet: about 18 km/h, in m/s. */
export const FALLBACK_MS = 5;
/** Speeds above this (m/s, about 90 km/h) are treated as GPS glitches. */
export const MAX_MS = 25;
/** Do not report ETAs further out than this many seconds. */
export const ETA_HORIZON_S = 3600;
/** Max stops reported per vehicle. */
export const ETA_MAX_STOPS = 40;

const SEG_ALPHA = 0.2;
const ROUTE_ALPHA = 0.05;
const SEG_MIN_SAMPLES = 3;
const ROUTE_MIN_SAMPLES = 10;

/** 0 rush hour, 1 daytime, 2 evening and night. Computed in Iasi local time. */
export type TimeBucket = 0 | 1 | 2;

const hourFmt = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Bucharest",
});

export function timeBucket(ms: number): TimeBucket {
  const h = Number(hourFmt.format(new Date(ms)));
  if ((h >= 7 && h < 9) || (h >= 16 && h < 19)) return 0;
  if (h >= 9 && h < 22) return 1;
  return 2;
}

interface Ewma {
  v: number;
  n: number;
}

export interface SpeedModelJson {
  seg: [string, number, number][];
  route: [string, number, number][];
}

/** Learns travel speed (m/s) per pattern segment and per route, by time of day. */
export class SpeedModel {
  private seg = new Map<string, Ewma>();
  private route = new Map<string, Ewma>();

  private static upd(map: Map<string, Ewma>, key: string, v: number, alpha: number) {
    const cur = map.get(key);
    if (!cur) map.set(key, { v, n: 1 });
    else {
      cur.v += alpha * (v - cur.v);
      cur.n += 1;
    }
  }

  observe(patternKey: string, routeId: string, seg: number, bucket: TimeBucket, ms: number) {
    if (!(ms > 0.3) || ms > MAX_MS) return;
    SpeedModel.upd(this.seg, `${patternKey}|${seg}|${bucket}`, ms, SEG_ALPHA);
    SpeedModel.upd(this.route, `${routeId}|${bucket}`, ms, ROUTE_ALPHA);
  }

  speed(patternKey: string, routeId: string, seg: number, bucket: TimeBucket): { ms: number; q: EtaQuality } {
    const s = this.seg.get(`${patternKey}|${seg}|${bucket}`);
    if (s && s.n >= SEG_MIN_SAMPLES) return { ms: s.v, q: 2 };
    const r = this.route.get(`${routeId}|${bucket}`);
    if (r && r.n >= ROUTE_MIN_SAMPLES) return { ms: r.v, q: 1 };
    return { ms: FALLBACK_MS, q: 0 };
  }

  get size(): number {
    return this.seg.size + this.route.size;
  }

  toJSON(): SpeedModelJson {
    const dump = (m: Map<string, Ewma>) =>
      [...m].map(([k, e]) => [k, Math.round(e.v * 100) / 100, Math.min(e.n, 1000)] as [string, number, number]);
    return { seg: dump(this.seg), route: dump(this.route) };
  }

  static fromJSON(json: SpeedModelJson | null | undefined): SpeedModel {
    const m = new SpeedModel();
    if (!json) return m;
    for (const [k, v, n] of json.seg ?? []) m.seg.set(k, { v, n });
    for (const [k, v, n] of json.route ?? []) m.route.set(k, { v, n });
    return m;
  }
}

/** Index of the segment (travel from stop j to j+1) that contains distance d. */
export function segmentAt(stopDist: readonly number[], d: number): number {
  let lo = 0;
  let hi = Math.max(0, stopDist.length - 2);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (stopDist[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export interface EtaPattern {
  key: string;
  routeId: string;
  stopDist: readonly number[];
}

export interface EtaResult {
  /** Index of the next stop. */
  ni: number;
  /** Seconds to each stop from `ni`. */
  e: number[];
  q: EtaQuality;
}

/**
 * Estimate arrival times at every remaining stop of a pattern for a vehicle that
 * is `progress` meters along its shape.
 */
export function computeEtas(
  pattern: EtaPattern,
  progress: number,
  model: SpeedModel,
  bucket: TimeBucket,
): EtaResult {
  const sd = pattern.stopDist;
  let ni = 0;
  // A vehicle within 20 m past a stop is still serving it.
  while (ni < sd.length && sd[ni] < progress - 20) ni++;
  const e: number[] = [];
  let q: EtaQuality = 2;
  let t = 0;
  let pos = progress;
  const last = Math.min(sd.length, ni + ETA_MAX_STOPS);
  for (let i = ni; i < last; i++) {
    const dist = Math.max(0, sd[i] - pos);
    const seg = Math.max(0, i - 1);
    const { ms, q: sq } = model.speed(pattern.key, pattern.routeId, seg, bucket);
    if (sq < q) q = sq;
    t += dist / ms;
    if (t > ETA_HORIZON_S) break;
    e.push(Math.round(t));
    if (i < sd.length - 1) t += DWELL_S;
    pos = Math.max(pos, sd[i]);
  }
  return { ni, e, q };
}

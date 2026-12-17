export const EARTH_R = 6371008.8;
const RAD = Math.PI / 180;

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial bearing from point 1 to point 2, degrees clockwise from north, 0..360. */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x =
    Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) -
    Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/* ---------- Google encoded polyline, precision 5 ---------- */

export function encodePolyline(points: ReadonlyArray<readonly [number, number]>): string {
  let out = "";
  let pLat = 0;
  let pLon = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lat, lon] of points) {
    const la = Math.round(lat * 1e5);
    const lo = Math.round(lon * 1e5);
    out += enc(la - pLat) + enc(lo - pLon);
    pLat = la;
    pLon = lo;
  }
  return out;
}

export function decodePolyline(str: string): [number, number][] {
  const pts: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < str.length + 1);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lon += next();
    pts.push([lat / 1e5, lon / 1e5]);
  }
  return pts;
}

/* ---------- Path: a polyline with cumulative distances ---------- */

export interface Projection {
  /** Distance along the path in meters. */
  dist: number;
  /** Distance from the path in meters. */
  lateral: number;
  /** Index of the segment the point projects onto. */
  seg: number;
}

export class Path {
  readonly lat: Float64Array;
  readonly lon: Float64Array;
  /** cum[i] = distance from the start to point i. */
  readonly cum: Float64Array;

  constructor(points: ReadonlyArray<readonly [number, number]>) {
    const n = points.length;
    this.lat = new Float64Array(n);
    this.lon = new Float64Array(n);
    this.cum = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.lat[i] = points[i][0];
      this.lon[i] = points[i][1];
      if (i > 0) {
        this.cum[i] = this.cum[i - 1] + haversine(this.lat[i - 1], this.lon[i - 1], this.lat[i], this.lon[i]);
      }
    }
  }

  get length(): number {
    return this.cum.length ? this.cum[this.cum.length - 1] : 0;
  }

  get size(): number {
    return this.cum.length;
  }

  /**
   * Project a point onto the path. `window` limits the search to the part of the
   * path between two distances, so loops and out-and-back routes stay unambiguous.
   */
  project(lat: number, lon: number, window?: readonly [number, number]): Projection | null {
    const n = this.size;
    if (n === 0) return null;
    if (n === 1) {
      return { dist: 0, lateral: haversine(lat, lon, this.lat[0], this.lon[0]), seg: 0 };
    }
    const minD = window ? window[0] : -Infinity;
    const maxD = window ? window[1] : Infinity;
    const kx = Math.cos(lat * RAD) * EARTH_R * RAD;
    const ky = EARTH_R * RAD;
    let best: Projection | null = null;
    for (let i = 0; i < n - 1; i++) {
      if (this.cum[i + 1] < minD) continue;
      if (this.cum[i] > maxD) break;
      const ax = (this.lon[i] - lon) * kx;
      const ay = (this.lat[i] - lat) * ky;
      const bx = (this.lon[i + 1] - lon) * kx;
      const by = (this.lat[i + 1] - lat) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      // Parameter of the point (origin) projected on the segment a->b.
      let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const lateral = Math.hypot(px, py);
      if (!best || lateral < best.lateral) {
        const segLen = this.cum[i + 1] - this.cum[i];
        best = { dist: this.cum[i] + t * segLen, lateral, seg: i };
      }
    }
    return best;
  }

  /** Position and heading at a distance along the path. */
  pointAt(dist: number): { lat: number; lon: number; bearing: number } {
    const n = this.size;
    if (n === 0) return { lat: 0, lon: 0, bearing: 0 };
    if (n === 1) return { lat: this.lat[0], lon: this.lon[0], bearing: 0 };
    const d = Math.max(0, Math.min(this.length, dist));
    // Binary search for the segment containing d.
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    const segLen = this.cum[lo + 1] - this.cum[lo];
    const t = segLen > 0 ? (d - this.cum[lo]) / segLen : 0;
    return {
      lat: this.lat[lo] + t * (this.lat[lo + 1] - this.lat[lo]),
      lon: this.lon[lo] + t * (this.lon[lo + 1] - this.lon[lo]),
      bearing: bearing(this.lat[lo], this.lon[lo], this.lat[lo + 1], this.lon[lo + 1]),
    };
  }
}

/** Remove consecutive duplicate points, which would produce zero-length segments. */
export function dedupePoints(points: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

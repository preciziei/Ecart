import type { GeocodeResult } from "../shared/geocode";

/** Iași urban area. Photon results outside this box are dropped. */
export const IASI_BBOX = { minLat: 47.05, minLon: 27.45, maxLat: 47.28, maxLon: 27.72 };

export type { GeocodeResult };

interface PhotonFeature {
  geometry?: { coordinates?: number[] };
  properties?: Record<string, unknown>;
}

/** Map a Photon GeoJSON body to a short list of places inside the city. */
export function parsePhoton(body: unknown): GeocodeResult[] {
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: GeocodeResult[] = [];
  for (const raw of features) {
    const feat = raw as PhotonFeature;
    const lon = feat.geometry?.coordinates?.[0];
    const lat = feat.geometry?.coordinates?.[1];
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    if (lat < IASI_BBOX.minLat || lat > IASI_BBOX.maxLat || lon < IASI_BBOX.minLon || lon > IASI_BBOX.maxLon) continue;
    const props = feat.properties ?? {};
    const text = (key: string) => (typeof props[key] === "string" ? (props[key] as string).trim() : "");
    const name = text("name") || text("street") || text("city");
    if (!name) continue;
    const street = text("street");
    const city = text("city") || text("county");
    const label = [name, street && street !== name ? street : "", city].filter(Boolean).join(", ");
    out.push({ name, label, lat, lon });
    if (out.length >= 6) break;
  }
  return out;
}

export interface RateSlot {
  n: number;
  reset: number;
}

/** True when this IP may call the geocoder. 30 requests per minute, per isolate. */
export function allowGeocode(ip: string, now: number, store: Map<string, RateSlot>, limit = 30): boolean {
  const slot = store.get(ip);
  if (!slot || slot.reset <= now) {
    if (store.size > 4000) store.clear();
    store.set(ip, { n: 1, reset: now + 60_000 });
    return true;
  }
  slot.n += 1;
  return slot.n <= limit;
}

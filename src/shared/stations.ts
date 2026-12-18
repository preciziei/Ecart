import { haversine } from "./geo";
import type { StopInfo } from "./types";

/** Stops that share a name and sit close together (usually the two sides of a street). */
export interface Station {
  /** Id of the first member stop, stable for a given bundle. */
  id: string;
  name: string;
  lat: number;
  lon: number;
  stops: string[];
}

/** Same-name stops farther apart than this are different stations. */
export const STATION_RADIUS_M = 250;

/** Group stops by normalized name, then by single-link proximity inside each name. */
export function clusterStations(stops: readonly StopInfo[], norm: (s: string) => string): Station[] {
  const byName = new Map<string, StopInfo[]>();
  for (const s of stops) {
    const k = norm(s.name);
    const list = byName.get(k);
    if (list) list.push(s);
    else byName.set(k, [s]);
  }
  const out: Station[] = [];
  for (const group of byName.values()) {
    const parent = group.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (haversine(group[i].lat, group[i].lon, group[j].lat, group[j].lon) <= STATION_RADIUS_M) {
          parent[find(i)] = find(j);
        }
      }
    }
    const members = new Map<number, StopInfo[]>();
    group.forEach((s, i) => {
      const r = find(i);
      const list = members.get(r);
      if (list) list.push(s);
      else members.set(r, [s]);
    });
    for (const list of members.values()) {
      list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      out.push({
        id: list[0].id,
        name: list[0].name,
        lat: list.reduce((a, s) => a + s.lat, 0) / list.length,
        lon: list.reduce((a, s) => a + s.lon, 0) / list.length,
        stops: list.map((s) => s.id),
      });
    }
  }
  return out;
}

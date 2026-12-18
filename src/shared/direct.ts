import { haversine } from "./geo";
import { etaSeconds, stopIndexFrom, type LatLon } from "./trip";
import type { LiveVehicle, PatternInfo } from "./types";

/** Stops farther than this are not a walk to the start or from the end. */
export const MAX_WALK_M = 600;
const WALK_MPS = 1.3;
const NEARBY_CAP = 8;

export interface DirectStop {
  id: string;
  lat: number;
  lon: number;
}

export interface DirectOption {
  routeId: string;
  patternId: number;
  patternKey: string;
  headsign: string;
  boardStopId: string;
  alightStopId: string;
  boardWalkM: number;
  alightWalkM: number;
  rideStops: number;
  waitS?: number;
  rideS?: number;
  vehicleId?: string;
}

export interface DirectResult {
  options: DirectOption[];
  originStops: number;
  destStops: number;
}

interface Near {
  id: string;
  meters: number;
}

function nearby(stops: readonly DirectStop[], point: LatLon): Near[] {
  const out: Near[] = [];
  for (const s of stops) {
    const meters = haversine(point.lat, point.lon, s.lat, s.lon);
    if (meters <= MAX_WALK_M) out.push({ id: s.id, meters });
  }
  out.sort((a, b) => a.meters - b.meters);
  return out.slice(0, NEARBY_CAP);
}

/**
 * Direct rides from a point to a point: a pattern that visits a stop near the start
 * before a stop near the end. Ranked by walk plus wait plus ride.
 * `originStopId` forces the boarding stop (walk treated as zero) instead of searching near `from`.
 */
export function directOptions(input: {
  from: LatLon;
  to: LatLon;
  originStopId?: string | null;
  stops: readonly DirectStop[];
  patterns: readonly PatternInfo[];
  vehicles: readonly Pick<LiveVehicle, "id" | "p" | "ni" | "e" | "ts">[];
  now: number;
}): DirectResult {
  const forced = input.originStopId ? input.stops.find((s) => s.id === input.originStopId) : undefined;
  const origins: Near[] = forced ? [{ id: forced.id, meters: 0 }] : nearby(input.stops, input.from);
  const dests = nearby(input.stops, input.to);
  if (origins.length === 0 || dests.length === 0) {
    return { options: [], originStops: origins.length, destStops: dests.length };
  }

  const originIds = new Set(origins.map((s) => s.id));
  const destIds = new Set(dests.map((s) => s.id));
  const originM = new Map(origins.map((s) => [s.id, s.meters]));
  const destM = new Map(dests.map((s) => [s.id, s.meters]));
  const options: DirectOption[] = [];

  for (const pattern of input.patterns) {
    let best: { board: number; alight: number; walk: number } | null = null;
    for (let i = 0; i < pattern.stops.length; i++) {
      const boardId = pattern.stops[i];
      if (!originIds.has(boardId)) continue;
      for (const destId of destIds) {
        if (destId === boardId) continue;
        const j = stopIndexFrom(pattern.stops, destId, i + 1);
        if (j < 0) continue;
        const walk = (originM.get(boardId) ?? 0) + (destM.get(destId) ?? 0);
        if (!best || walk < best.walk || (walk === best.walk && j - i < best.alight - best.board)) {
          best = { board: i, alight: j, walk };
        }
      }
    }
    if (!best) continue;

    const boardId = pattern.stops[best.board];
    const alightId = pattern.stops[best.alight];
    let vehicleId: string | undefined;
    let waitS: number | undefined;
    let rideS: number | undefined;
    for (const v of input.vehicles) {
      if (v.p !== pattern.id || v.ni > best.board) continue;
      const age = Math.max(0, (input.now - v.ts) / 1000);
      const wait = etaSeconds(v.e, v.ni, best.board, age);
      const arrive = etaSeconds(v.e, v.ni, best.alight, age);
      const score = wait ?? Number.POSITIVE_INFINITY;
      if (vehicleId != null && score >= (waitS ?? Number.POSITIVE_INFINITY)) continue;
      vehicleId = v.id;
      waitS = wait;
      rideS = wait != null && arrive != null ? Math.max(0, arrive - wait) : undefined;
    }

    options.push({
      routeId: pattern.routeId,
      patternId: pattern.id,
      patternKey: pattern.key,
      headsign: pattern.headsign,
      boardStopId: boardId,
      alightStopId: alightId,
      boardWalkM: originM.get(boardId) ?? 0,
      alightWalkM: destM.get(alightId) ?? 0,
      rideStops: best.alight - best.board,
      waitS,
      rideS,
      vehicleId,
    });
  }

  options.sort((a, b) => {
    const running = Number(b.vehicleId != null) - Number(a.vehicleId != null);
    if (running) return running;
    return cost(a) - cost(b);
  });
  return { options: options.slice(0, 6), originStops: origins.length, destStops: dests.length };
}

function cost(o: DirectOption): number {
  const walkS = (o.boardWalkM + o.alightWalkM) / WALK_MPS;
  const wait = o.waitS ?? 20 * 60;
  const ride = o.rideS ?? o.rideStops * 90;
  return walkS + wait + ride;
}

/** Minutes on foot. A stop you are already at is zero. */
export function walkMinutes(meters: number): number {
  if (meters < 40) return meters <= 0 ? 0 : 1;
  return Math.max(1, Math.round(meters / (WALK_MPS * 60)));
}

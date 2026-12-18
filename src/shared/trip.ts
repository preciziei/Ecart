import { haversine } from "./geo";
import type { LiveVehicle } from "./types";

export interface LatLon {
  lat: number;
  lon: number;
}

/** First index of `stopId` at or after `minIdx`, or -1 when this run never reaches it. */
export function stopIndexFrom(stops: readonly string[], stopId: string, minIdx: number): number {
  for (let i = Math.max(0, minIdx); i < stops.length; i++) {
    if (stops[i] === stopId) return i;
  }
  return -1;
}

/** Upcoming visit, or the one just passed when the vehicle is already beyond it. */
export function visitIndex(stops: readonly string[], stopId: string, minIdx: number): number {
  const ahead = stopIndexFrom(stops, stopId, minIdx);
  if (ahead >= 0) return ahead;
  for (let i = Math.min(minIdx, stops.length) - 1; i >= 0; i--) {
    if (stops[i] === stopId) return i;
  }
  return -1;
}

/** A trip the rider started. Pattern ids change when the bundle refreshes; `patternKey` does not. */
export interface SavedTrip {
  vehicleId: string;
  patternKey: string | null;
  from: string | null;
  to: string | null;
  startedAt: number;
  /** When the vehicle first dropped out of the live feed. */
  missingSince: number | null;
  /** When the ride reached the destination, so the pill can hold briefly. */
  arrivedAt: number | null;
}

/** Drop a trip once the vehicle has been gone this long. */
export const TRIP_MISSING_MS = 5 * 60 * 1000;
/** Keep the arrived state on screen before clearing it. */
export const TRIP_ARRIVED_HOLD_MS = 20 * 1000;

export function tripShouldEnd(input: {
  phase: TripPhase | null;
  arrivedAt: number | null;
  missingSince: number | null;
  now: number;
}): boolean {
  if (input.phase === "arrived" && input.arrivedAt != null && input.now - input.arrivedAt >= TRIP_ARRIVED_HOLD_MS) return true;
  if (input.missingSince != null && input.now - input.missingSince >= TRIP_MISSING_MS) return true;
  return false;
}

export interface BoardingSuggestion {
  stopId: string;
  index: number;
  meters: number;
}

/**
 * Closest stop the vehicle still has ahead of it. Stops already passed are ignored,
 * so a nearby stop behind the vehicle is never offered.
 */
export function suggestBoarding<T extends LatLon>(
  nextIdx: number,
  stops: readonly string[],
  stopPos: ReadonlyMap<string, T>,
  me: LatLon,
): BoardingSuggestion | null {
  let best: BoardingSuggestion | null = null;
  for (let i = Math.max(0, nextIdx); i < stops.length; i++) {
    const pos = stopPos.get(stops[i]);
    if (!pos) continue;
    const meters = haversine(me.lat, me.lon, pos.lat, pos.lon);
    if (!best || meters < best.meters) best = { stopId: stops[i], index: i, meters };
  }
  return best;
}

/** Seconds until stop `stopIdx`, minus the age of the GPS fix. Missing once the ETA horizon runs out. */
export function etaSeconds(e: readonly number[], ni: number, stopIdx: number, ageS: number): number | undefined {
  const off = stopIdx - ni;
  if (off < 0 || off >= e.length) return undefined;
  return Math.max(0, e[off] - ageS);
}

export type TripPhase = "waiting" | "riding" | "alight" | "arrived" | "passed";

export interface TripProgress {
  phase: TripPhase;
  /** Stops from the next stop through the boarding stop, inclusive. 0 when not waiting there. */
  stopsToBoard: number;
  secsToBoard?: number;
  /** Stops from the next stop through the destination, inclusive. */
  stopsToDest: number;
  secsToDest?: number;
  nextIdx: number;
}

/**
 * Where the ride stands. `toIdx` below 0 means no destination yet.
 * Indexes come from {@link stopIndexFrom}, so a loop uses the upcoming visit.
 */
export function tripProgress(
  v: Pick<LiveVehicle, "ni" | "e">,
  pattern: { stops: readonly string[] },
  fromIdx: number,
  toIdx: number,
  ageS: number,
): TripProgress {
  const n = pattern.stops.length;
  const ni = v.ni;
  const nextIdx = n === 0 ? 0 : Math.min(Math.max(ni, 0), n - 1);
  const hasDest = toIdx >= 0 && toIdx < n;
  const none = { stopsToBoard: 0, secsToBoard: undefined, stopsToDest: 0, secsToDest: undefined, nextIdx };

  if (fromIdx < 0 || fromIdx >= n) return { phase: "passed", ...none };

  if (hasDest && ni > toIdx) return { phase: "arrived", ...none, secsToDest: 0 };

  if (hasDest && ni === toIdx) {
    return {
      phase: "alight",
      stopsToBoard: 0,
      secsToBoard: undefined,
      stopsToDest: 1,
      secsToDest: etaSeconds(v.e, ni, toIdx, ageS),
      nextIdx,
    };
  }

  // Boarding stop is behind. With a destination still ahead the rider is on board.
  if (ni > fromIdx) {
    if (!hasDest || toIdx <= fromIdx) return { phase: "passed", ...none };
    return {
      phase: "riding",
      stopsToBoard: 0,
      secsToBoard: undefined,
      stopsToDest: toIdx - ni + 1,
      secsToDest: etaSeconds(v.e, ni, toIdx, ageS),
      nextIdx,
    };
  }

  return {
    phase: "waiting",
    stopsToBoard: fromIdx - ni + 1,
    secsToBoard: etaSeconds(v.e, ni, fromIdx, ageS),
    stopsToDest: hasDest && toIdx > fromIdx ? toIdx - ni + 1 : 0,
    secsToDest: hasDest && toIdx > fromIdx ? etaSeconds(v.e, ni, toIdx, ageS) : undefined,
    nextIdx,
  };
}

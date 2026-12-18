import { tripProgress, visitIndex, stopIndexFrom, type SavedTrip, type TripProgress } from "./trip";
import type { LiveVehicle, PatternInfo, RouteInfo } from "./types";

export interface ActiveTripView {
  trip: SavedTrip | null;
  vehicle?: LiveVehicle;
  pattern?: PatternInfo;
  route?: RouteInfo;
  fromIdx: number;
  toIdx: number;
  progress: TripProgress | null;
  /** The live feed is in and this vehicle is not in it. */
  missing: boolean;
}

/**
 * Pattern ids are indexes into one bundle. After a refresh the same run keeps its key.
 * When the vehicle has moved onto a different pattern, follow the vehicle.
 */
export function resolveTripPattern(
  patterns: readonly PatternInfo[],
  vehicle: { p: number } | undefined,
  patternKey: string | null,
): PatternInfo | undefined {
  const current = vehicle && vehicle.p >= 0 ? patterns[vehicle.p] : undefined;
  if (!patternKey) return current;
  const saved = patterns.find((p) => p.key === patternKey);
  if (saved && (!current || current.key === patternKey)) return saved;
  return current ?? saved;
}

export function deriveActiveTrip(input: {
  trip: SavedTrip | null;
  now: number;
  vehicles: readonly LiveVehicle[] | null;
  patterns: readonly PatternInfo[] | null;
  routesById: ReadonlyMap<string, RouteInfo> | null;
}): ActiveTripView {
  const empty: ActiveTripView = { trip: input.trip, fromIdx: -1, toIdx: -1, progress: null, missing: false };
  const trip = input.trip;
  if (!trip) return empty;
  const vehicle = input.vehicles?.find((v) => v.id === trip.vehicleId);
  const missing = input.vehicles != null && !vehicle;
  const pattern = input.patterns ? resolveTripPattern(input.patterns, vehicle, trip.patternKey) : undefined;
  const route =
    pattern && input.routesById
      ? input.routesById.get(pattern.routeId)
      : vehicle && input.routesById
        ? input.routesById.get(vehicle.r)
        : undefined;
  if (!vehicle || !pattern || !trip.from) {
    return { trip, vehicle, pattern, route, fromIdx: -1, toIdx: -1, progress: null, missing };
  }
  const fromIdx = visitIndex(pattern.stops, trip.from, vehicle.ni);
  const toIdx = trip.to && fromIdx >= 0 ? stopIndexFrom(pattern.stops, trip.to, fromIdx + 1) : -1;
  const age = Math.max(0, (input.now - vehicle.ts) / 1000);
  const progress = fromIdx >= 0 ? tripProgress(vehicle, pattern, fromIdx, toIdx, age) : null;
  return { trip, vehicle, pattern, route, fromIdx, toIdx, progress, missing };
}

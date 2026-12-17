import type { ArrivalInfo, LiveVehicle, PatternInfo } from "./types";

/** All upcoming arrivals at a stop, soonest first. */
export function arrivalsForStop(
  stopId: string,
  vehicles: readonly LiveVehicle[],
  patterns: readonly PatternInfo[],
  now: number,
): ArrivalInfo[] {
  const out: ArrivalInfo[] = [];
  for (const v of vehicles) {
    if (v.p < 0) continue;
    const pat = patterns[v.p];
    if (!pat) continue;
    const age = Math.max(0, Math.round((now - v.ts) / 1000));
    for (let i = v.ni; i < pat.stops.length; i++) {
      if (pat.stops[i] !== stopId) continue;
      const sec = v.e[i - v.ni];
      if (sec === undefined) break;
      // Time already elapsed since the fix counts against the estimate.
      out.push({
        vehicleId: v.id,
        label: v.label,
        routeId: v.r,
        patternId: v.p,
        seconds: Math.max(0, sec - age),
        quality: v.q,
        age,
      });
      break;
    }
  }
  return out.sort((a, b) => a.seconds - b.seconds);
}

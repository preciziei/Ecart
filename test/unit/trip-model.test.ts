import { describe, expect, it } from "vitest";
import { deriveActiveTrip, resolveTripPattern } from "../../src/shared/trip-model";
import type { SavedTrip } from "../../src/shared/trip";
import type { LiveVehicle, PatternInfo } from "../../src/shared/types";

function pattern(id: number, key: string, stops: string[]): PatternInfo {
  return { id, key, routeId: "r", dir: 0, headsign: "End", stops, stopDist: stops.map((_, i) => i * 100), length: stops.length * 100, shape: "" };
}

const trip: SavedTrip = {
  vehicleId: "v",
  patternKey: "old",
  from: "b",
  to: "d",
  startedAt: 0,
  missingSince: null,
  arrivedAt: null,
};

describe("resolveTripPattern", () => {
  const patterns = [pattern(0, "new", ["a", "b"]), pattern(1, "old", ["a", "b", "c", "d"])];

  it("keeps the saved pattern when the bundle index has moved", () => {
    expect(resolveTripPattern(patterns, { p: 1 }, "old")?.id).toBe(1);
    expect(resolveTripPattern(patterns, undefined, "old")?.key).toBe("old");
  });

  it("follows the vehicle onto a different pattern", () => {
    expect(resolveTripPattern(patterns, { p: 0 }, "old")?.key).toBe("new");
  });
});

describe("deriveActiveTrip", () => {
  const patterns = [pattern(0, "old", ["a", "b", "c", "d"])];
  const vehicle = { id: "v", r: "r", p: 0, ni: 1, e: [30, 90, 150], ts: 10_000 } as LiveVehicle;

  it("rides from the saved stops on the resolved pattern", () => {
    const view = deriveActiveTrip({
      trip,
      now: 10_000,
      vehicles: [vehicle],
      patterns,
      routesById: new Map([["r", { id: "r", short: "1", long: "", color: "1565c0", type: 3 }]]),
    });
    expect(view.missing).toBe(false);
    expect(view.fromIdx).toBe(1);
    expect(view.toIdx).toBe(3);
    expect(view.progress?.phase).toBe("waiting");
    expect(view.route?.short).toBe("1");
  });

  it("marks the trip missing only once a snapshot has arrived without the vehicle", () => {
    expect(deriveActiveTrip({ trip, now: 0, vehicles: null, patterns, routesById: null }).missing).toBe(false);
    expect(deriveActiveTrip({ trip, now: 0, vehicles: [], patterns, routesById: null }).missing).toBe(true);
  });
});

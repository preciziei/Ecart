import { describe, expect, it } from "vitest";
import { etaSeconds, stopIndexFrom, suggestBoarding, tripProgress, tripShouldEnd, TRIP_ARRIVED_HOLD_MS, TRIP_MISSING_MS, visitIndex } from "../../src/shared/trip";

const stops = ["a", "b", "c", "d", "e", "a"];
const pattern = { stops };

describe("visitIndex", () => {
  it("uses the upcoming visit and falls back to the one just passed", () => {
    expect(visitIndex(stops, "a", 1)).toBe(5);
    expect(visitIndex(stops, "b", 3)).toBe(1);
    expect(visitIndex(stops, "z", 1)).toBe(-1);
  });
});

describe("tripShouldEnd", () => {
  const now = 1_000_000;

  it("holds the arrived state, then ends", () => {
    expect(tripShouldEnd({ phase: "arrived", arrivedAt: now, missingSince: null, now })).toBe(false);
    expect(tripShouldEnd({ phase: "arrived", arrivedAt: now - TRIP_ARRIVED_HOLD_MS, missingSince: null, now })).toBe(true);
    expect(tripShouldEnd({ phase: "riding", arrivedAt: now - TRIP_ARRIVED_HOLD_MS, missingSince: null, now })).toBe(false);
  });

  it("ends once the vehicle has been missing long enough", () => {
    expect(tripShouldEnd({ phase: null, arrivedAt: null, missingSince: now - 1000, now })).toBe(false);
    expect(tripShouldEnd({ phase: null, arrivedAt: null, missingSince: now - TRIP_MISSING_MS, now })).toBe(true);
  });
});

describe("stopIndexFrom", () => {
  it("finds the upcoming visit on a loop and ignores the one already passed", () => {
    expect(stopIndexFrom(stops, "a", 0)).toBe(0);
    expect(stopIndexFrom(stops, "a", 1)).toBe(5);
    expect(stopIndexFrom(stops, "a", 6)).toBe(-1);
    expect(stopIndexFrom(stops, "z", 0)).toBe(-1);
  });
});

describe("suggestBoarding", () => {
  const pos = new Map([
    ["a", { lat: 47, lon: 27 }],
    ["b", { lat: 47.01, lon: 27 }],
    ["c", { lat: 47.02, lon: 27 }],
  ]);

  it("picks the closest stop that is still ahead", () => {
    // Closer to "a", which the vehicle has already passed.
    const me = { lat: 47.001, lon: 27 };
    const hit = suggestBoarding(1, ["a", "b", "c"], pos, me);
    expect(hit?.stopId).toBe("b");
    expect(hit?.index).toBe(1);
    expect(hit!.meters).toBeGreaterThan(800);
    expect(hit!.meters).toBeLessThan(1200);
  });

  it("returns null when nothing is ahead", () => {
    expect(suggestBoarding(3, ["a", "b"], pos, { lat: 47, lon: 27 })).toBeNull();
  });
});

describe("etaSeconds", () => {
  it("subtracts the age of the fix and clamps at zero", () => {
    expect(etaSeconds([100, 200], 2, 3, 40)).toBe(160);
    expect(etaSeconds([30], 0, 0, 90)).toBe(0);
  });

  it("is missing past the reported horizon", () => {
    expect(etaSeconds([10, 20], 0, 2, 0)).toBeUndefined();
    expect(etaSeconds([10], 4, 3, 0)).toBeUndefined();
  });
});

describe("tripProgress", () => {
  const v = (ni: number, e: number[]) => ({ ni, e });

  it("counts stops and seconds until boarding", () => {
    const p = tripProgress(v(1, [60, 120, 180, 240]), pattern, 3, -1, 15);
    expect(p.phase).toBe("waiting");
    expect(p.stopsToBoard).toBe(3);
    expect(p.secsToBoard).toBe(165);
    expect(p.stopsToDest).toBe(0);
    expect(p.nextIdx).toBe(1);
  });

  it("leaves the time unset when the destination is beyond the ETA horizon", () => {
    const p = tripProgress(v(0, [30, 60]), pattern, 1, 5, 0);
    expect(p.phase).toBe("waiting");
    expect(p.secsToBoard).toBe(60);
    expect(p.stopsToDest).toBe(6);
    expect(p.secsToDest).toBeUndefined();
  });

  it("switches to riding once the boarding stop is behind and the destination is ahead", () => {
    const p = tripProgress(v(3, [40, 80, 120]), pattern, 1, 5, 0);
    expect(p.phase).toBe("riding");
    expect(p.stopsToBoard).toBe(0);
    expect(p.stopsToDest).toBe(3);
    expect(p.secsToDest).toBe(120);
  });

  it("says to get off when the next stop is the destination", () => {
    const p = tripProgress(v(4, [25]), pattern, 1, 4, 5);
    expect(p.phase).toBe("alight");
    expect(p.stopsToDest).toBe(1);
    expect(p.secsToDest).toBe(20);
  });

  it("arrives after the destination and reports a missed boarding stop", () => {
    expect(tripProgress(v(5, []), pattern, 1, 4, 0).phase).toBe("arrived");
    expect(tripProgress(v(4, []), pattern, 2, -1, 0).phase).toBe("passed");
    expect(tripProgress(v(1, [10]), pattern, -1, 3, 0).phase).toBe("passed");
  });
});

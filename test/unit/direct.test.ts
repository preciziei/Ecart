import { describe, expect, it } from "vitest";
import { directOptions, walkMinutes } from "../../src/shared/direct";
import type { PatternInfo } from "../../src/shared/types";

const stops = [
  { id: "a", lat: 47.16, lon: 27.58 },
  { id: "b", lat: 47.165, lon: 27.59 },
  { id: "c", lat: 47.17, lon: 27.6 },
  { id: "far", lat: 47.3, lon: 27.9 },
];

function pattern(over: Partial<PatternInfo> & Pick<PatternInfo, "id" | "routeId" | "stops">): PatternInfo {
  return {
    key: `k${over.id}`,
    dir: 0,
    headsign: "C",
    stopDist: over.stops.map((_, i) => i * 400),
    length: over.stops.length * 400,
    shape: "",
    ...over,
  };
}

describe("directOptions", () => {
  const patterns = [
    pattern({ id: 0, routeId: "r1", stops: ["a", "b", "c"] }),
    pattern({ id: 1, routeId: "r2", stops: ["c", "b", "a"], headsign: "A" }),
  ];

  it("finds the line that visits the start before the destination and attaches the next vehicle", () => {
    const res = directOptions({
      from: { lat: 47.1602, lon: 27.5802 },
      to: { lat: 47.1701, lon: 27.6001 },
      stops,
      patterns,
      vehicles: [{ id: "v1", p: 0, ni: 0, e: [60, 180, 300], ts: 1_000 }],
      now: 1_000,
    });
    expect(res.originStops).toBeGreaterThan(0);
    expect(res.destStops).toBeGreaterThan(0);
    expect(res.options).toHaveLength(1);
    const opt = res.options[0];
    expect(opt.routeId).toBe("r1");
    expect(opt.boardStopId).toBe("a");
    expect(opt.alightStopId).toBe("c");
    expect(opt.vehicleId).toBe("v1");
    expect(opt.waitS).toBe(60);
    expect(opt.rideS).toBe(240);
    expect(opt.rideStops).toBe(2);
  });

  it("reports when a side has no stop within walking distance", () => {
    const res = directOptions({
      from: { lat: 48.2, lon: 28.4 },
      to: stops[0],
      stops,
      patterns,
      vehicles: [],
      now: 0,
    });
    expect(res.options).toEqual([]);
    expect(res.originStops).toBe(0);
    expect(res.destStops).toBeGreaterThan(0);
  });

  it("can board at a chosen stop even when the rider is far from it", () => {
    const res = directOptions({
      from: stops[3],
      to: stops[2],
      originStopId: "a",
      stops,
      patterns,
      vehicles: [],
      now: 0,
    });
    expect(res.options[0]?.boardStopId).toBe("a");
    expect(res.options[0]?.boardWalkM).toBe(0);
    expect(res.options[0]?.vehicleId).toBeUndefined();
  });
});

describe("walkMinutes", () => {
  it("is zero at the stop and rounds a real walk", () => {
    expect(walkMinutes(0)).toBe(0);
    expect(walkMinutes(20)).toBe(1);
    expect(walkMinutes(600)).toBeGreaterThan(5);
  });
});

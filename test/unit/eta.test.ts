import { describe, expect, it } from "vitest";
import { DWELL_S, FALLBACK_MS, SpeedModel, computeEtas, segmentAt, timeBucket } from "../../src/shared/eta";

const pattern = { key: "k", routeId: "r", stopDist: [0, 500, 1000, 2000] };

describe("eta", () => {
  it("uses the fallback speed and dwell time with no history", () => {
    const r = computeEtas(pattern, 0, new SpeedModel(), 1);
    expect(r.ni).toBe(0);
    expect(r.q).toBe(0);
    expect(r.e[0]).toBe(0);
    expect(r.e[1]).toBe(Math.round(DWELL_S + 500 / FALLBACK_MS));
    expect(r.e[3]).toBe(Math.round(3 * DWELL_S + 2000 / FALLBACK_MS));
  });

  it("skips stops already passed", () => {
    const r = computeEtas(pattern, 600, new SpeedModel(), 1);
    expect(r.ni).toBe(2);
    expect(r.e).toHaveLength(2);
    expect(r.e[0]).toBe(Math.round(400 / FALLBACK_MS));
  });

  it("learns segment speeds and reports quality", () => {
    const m = new SpeedModel();
    for (let i = 0; i < 5; i++) for (const seg of [0, 1, 2]) m.observe("k", "r", seg, 1, 10);
    const r = computeEtas(pattern, 0, m, 1);
    expect(r.q).toBe(2);
    expect(r.e[1]).toBe(Math.round(DWELL_S + 50));
  });

  it("falls back to the route speed after enough samples", () => {
    const m = new SpeedModel();
    for (let i = 0; i < 12; i++) m.observe("other", "r", 0, 1, 8);
    expect(m.speed("k", "r", 0, 1)).toEqual({ ms: 8, q: 1 });
  });

  it("ignores glitchy speeds and survives a JSON round trip", () => {
    const m = new SpeedModel();
    m.observe("k", "r", 0, 1, 0);
    m.observe("k", "r", 0, 1, 80);
    expect(m.size).toBe(0);
    for (let i = 0; i < 4; i++) m.observe("k", "r", 0, 1, 7);
    const copy = SpeedModel.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
    expect(copy.speed("k", "r", 0, 1).ms).toBeCloseTo(7, 1);
  });

  it("finds the segment for a distance", () => {
    expect(segmentAt(pattern.stopDist, 0)).toBe(0);
    expect(segmentAt(pattern.stopDist, 700)).toBe(1);
    expect(segmentAt(pattern.stopDist, 5000)).toBe(2);
  });

  it("buckets time of day in Iasi local time", () => {
    // 2026-12-17 06:00Z is 08:00 in Iasi (EET): rush hour.
    expect(timeBucket(Date.UTC(2026, 11, 17, 6, 0))).toBe(0);
    expect(timeBucket(Date.UTC(2026, 11, 17, 10, 0))).toBe(1);
    expect(timeBucket(Date.UTC(2026, 11, 17, 22, 0))).toBe(2);
  });
});

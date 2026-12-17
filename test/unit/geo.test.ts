import { describe, expect, it } from "vitest";
import { Path, decodePolyline, encodePolyline, haversine } from "../../src/shared/geo";

describe("geo", () => {
  it("haversine matches a known distance", () => {
    // Iasi Palas to Gara is roughly 1 km.
    const d = haversine(47.1585, 27.5867, 47.1622, 27.5806);
    expect(d).toBeGreaterThan(600);
    expect(d).toBeLessThan(900);
  });

  it("polyline round-trips at 1e-5 precision", () => {
    const pts: [number, number][] = [
      [47.15851, 27.58672],
      [47.1622, 27.5806],
      [-33.86785, 151.20732],
    ];
    expect(decodePolyline(encodePolyline(pts))).toEqual(pts);
  });

  it("projects onto the nearest segment and reports lateral offset", () => {
    const path = new Path([
      [47.0, 27.0],
      [47.0, 27.01],
      [47.01, 27.01],
    ]);
    const onFirst = path.project(47.0005, 27.005)!;
    expect(onFirst.seg).toBe(0);
    expect(onFirst.lateral).toBeGreaterThan(40);
    expect(onFirst.lateral).toBeLessThan(70);
    expect(onFirst.dist).toBeGreaterThan(path.cum[1] * 0.45);
    expect(onFirst.dist).toBeLessThan(path.cum[1] * 0.55);
  });

  it("window disambiguates out-and-back paths", () => {
    // Out along the same street and back again.
    const path = new Path([
      [47.0, 27.0],
      [47.0, 27.02],
      [47.0, 27.0],
    ]);
    const mid = path.cum[1];
    expect(path.project(47.0, 27.01, [mid + 1, Infinity])!.dist).toBeGreaterThan(mid);
    expect(path.project(47.0, 27.01, [0, mid - 1])!.dist).toBeLessThan(mid);
  });

  it("pointAt returns heading along the path", () => {
    const path = new Path([
      [47.0, 27.0],
      [47.0, 27.01],
    ]);
    const p = path.pointAt(path.length / 2);
    expect(p.bearing).toBeGreaterThan(89);
    expect(p.bearing).toBeLessThan(91);
    expect(p.lon).toBeCloseTo(27.005, 4);
  });
});

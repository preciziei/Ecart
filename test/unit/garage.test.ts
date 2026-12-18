import { describe, expect, it } from "vitest";
import { isGarageRoute, isUnknownRoute, markerText } from "../../src/app/lib/format";

describe("garage routes", () => {
  it("treats route 59 and 65 as garage assignments", () => {
    expect(isGarageRoute("59")).toBe(true);
    expect(isGarageRoute("65")).toBe(true);
    expect(isGarageRoute("28")).toBe(false);
    expect(isGarageRoute("75")).toBe(false);
    expect(isGarageRoute("")).toBe(false);
    expect(isGarageRoute("depot", "65")).toBe(true);
    expect(isGarageRoute("depot", " 59 ")).toBe(true);
    expect(isGarageRoute("depot", "28")).toBe(false);
  });

  it("labels a garage vehicle G and leaves service lines numbered", () => {
    expect(markerText("65")).toBe("G");
    expect(markerText("59")).toBe("G");
    expect(markerText("depot", "59")).toBe("G");
    expect(markerText("10", "28")).toBe("28");
    expect(markerText("75", "75")).toBe("75");
  });

  it("treats a route id with no timetable name as unknown and labels it CS", () => {
    expect(isUnknownRoute("75")).toBe(true);
    expect(isUnknownRoute("75", "  ")).toBe(true);
    expect(isUnknownRoute("75", "75")).toBe(false);
    expect(isUnknownRoute("59")).toBe(false);
    expect(isUnknownRoute("65", "65")).toBe(false);
    expect(isUnknownRoute("")).toBe(false);
    expect(isUnknownRoute("10", "28")).toBe(false);
    expect(markerText("75")).toBe("CS");
    expect(markerText("depot")).toBe("CS");
  });
});

import { describe, expect, it } from "vitest";
import { isGarageRoute, markerText } from "../../src/app/lib/format";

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
    expect(markerText("75")).toBe("75");
  });
});

import { describe, expect, it } from "vitest";
import { BIG_FRAC, detentVisible, FLICK_PX_PER_MS, MAP_PEEK_PX, settleSheet, sheetDetents, SMALL_MIN_PX } from "../../src/app/sheet";

const slot = 800;
const detents = sheetDetents(slot);

describe("settleSheet", () => {
  it("flick down from big lands on small", () => {
    expect(settleSheet(detents.big, -(FLICK_PX_PER_MS + 0.4), detents)).toBe("small");
  });

  it("a short drag stays on the nearest detent", () => {
    expect(settleSheet(detents.small + 30, 0.2, detents)).toBe("small");
    expect(settleSheet(detents.big - 40, 0, detents)).toBe("big");
  });

  it("a flick up from small lands on big and cannot pass it", () => {
    expect(settleSheet(detents.small, FLICK_PX_PER_MS + 0.4, detents)).toBe("big");
    expect(settleSheet(slot + 500, 4, detents)).toBe("big");
  });

  it("neither detent covers the map", () => {
    expect(detentVisible("big", slot)).toBeLessThanOrEqual(slot - MAP_PEEK_PX);
    expect(detentVisible("small", slot)).toBeGreaterThanOrEqual(SMALL_MIN_PX);
    expect(detentVisible("small", slot)).toBeLessThan(detentVisible("big", slot));
    expect(detentVisible("big", slot)).toBe(Math.round(slot * BIG_FRAC));
    expect(detentVisible("collapsed", slot)).toBe(detentVisible("small", slot));
    expect(detentVisible("big", 40)).toBeLessThanOrEqual(40);
    expect(detentVisible("small", 40)).toBeLessThanOrEqual(40);
  });
});

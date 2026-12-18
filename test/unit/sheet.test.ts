import { describe, expect, it } from "vitest";
import { detentVisible, FLICK_PX_PER_MS, settleSheet, sheetDetents } from "../../src/app/sheet";

const slot = 800;
const detents = sheetDetents(slot);

describe("settleSheet", () => {
  it("flick down from half lands on collapsed", () => {
    expect(settleSheet(detents.half, -(FLICK_PX_PER_MS + 0.4), detents)).toBe("collapsed");
  });

  it("a short drag stays on the nearest detent", () => {
    expect(settleSheet(detents.half + 30, 0.2, detents)).toBe("half");
    expect(settleSheet(detents.expanded - 40, 0, detents)).toBe("expanded");
  });

  it("expanded never exceeds the slot", () => {
    expect(detentVisible("expanded", slot)).toBe(slot);
    expect(settleSheet(slot + 500, 4, detents)).toBe("expanded");
    expect(detentVisible("expanded", 40)).toBeLessThanOrEqual(40);
    expect(detentVisible("collapsed", 40)).toBeLessThanOrEqual(40);
    expect(detentVisible("half", slot)).toBeLessThanOrEqual(slot);
  });
});

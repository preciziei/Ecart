import { describe, expect, it } from "vitest";
import { allowGeocode, parsePhoton } from "../../src/worker/geocode";

describe("parsePhoton", () => {
  it("keeps named places inside Iași and drops the rest", () => {
    const hits = parsePhoton({
      features: [
        {
          geometry: { coordinates: [27.59, 47.16] },
          properties: { name: "Palas", street: "Strada Palas", city: "Iași" },
        },
        {
          geometry: { coordinates: [26.1, 44.4] },
          properties: { name: "București", city: "București" },
        },
        { geometry: { coordinates: [27.58, 47.15] }, properties: { street: "Strada Lăpușneanu", city: "Iași" } },
        { geometry: { coordinates: [27.58, 47.15] }, properties: {} },
      ],
    });
    expect(hits.map((h) => h.name)).toEqual(["Palas", "Strada Lăpușneanu"]);
    expect(hits[0].label).toBe("Palas, Strada Palas, Iași");
  });

  it("returns nothing for a body that is not Photon GeoJSON", () => {
    expect(parsePhoton(null)).toEqual([]);
    expect(parsePhoton({ features: "nope" })).toEqual([]);
  });
});

describe("allowGeocode", () => {
  it("allows a burst and then refuses until the window resets", () => {
    const store = new Map();
    for (let i = 0; i < 30; i++) expect(allowGeocode("1.2.3.4", 1_000, store, 30)).toBe(true);
    expect(allowGeocode("1.2.3.4", 1_000, store, 30)).toBe(false);
    expect(allowGeocode("5.6.7.8", 1_000, store, 30)).toBe(true);
    expect(allowGeocode("1.2.3.4", 61_000, store, 30)).toBe(true);
  });
});

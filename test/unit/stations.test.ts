import { describe, expect, it } from "vitest";
import { clusterStations } from "../../src/shared/stations";
import type { StopInfo } from "../../src/shared/types";

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const stop = (id: string, name: string, lat: number, lon: number): StopInfo => ({ id, name, lat, lon });

describe("clusterStations", () => {
  it("merges same-name stops that are close, ignoring case and diacritics", () => {
    const out = clusterStations(
      [stop("2", "Piața Unirii", 47.1, 27.6), stop("1", "PIATA UNIRII", 47.1002, 27.6002), stop("3", "Copou", 47.1, 27.6)],
      norm,
    );
    expect(out).toHaveLength(2);
    const unirii = out.find((s) => s.stops.length === 2)!;
    expect(unirii.stops).toEqual(["1", "2"]);
    expect(unirii.id).toBe("1");
  });

  it("keeps same-name stops far apart as separate stations", () => {
    const out = clusterStations([stop("1", "Gara", 47.1, 27.6), stop("2", "Gara", 47.2, 27.7)], norm);
    expect(out).toHaveLength(2);
  });
});

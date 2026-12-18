import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeStopDest } from "../../src/shared/stopdest";
import type { PatternInfo, StopInfo } from "../../src/shared/types";
import { buildStatic } from "../../src/worker/build-static";
import { RouteRow, ShapeRow, StopRow, StopTimeRow, TripRow, parseRows } from "../../src/worker/tranzy";

// Same normalization as src/app/lib/format.ts norm().
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const mk = (id: number, headsign: string, stops: string[]) => ({ id, headsign, stops }) as unknown as PatternInfo;
const at = (id: string, name: string): StopInfo => ({ id, name, lat: 0, lon: 0 });

describe("computeStopDest", () => {
  const stops: StopInfo[] = ["A", "B", "C"].map((n) => ({ id: n, name: `Stop ${n}`, lat: 0, lon: 0 }));
  it("skips last stop, own name, and picks the most frequent", () => {
    const d = computeStopDest(
      stops,
      [mk(0, "Far", ["A", "B", "C"]), mk(1, " Far ", ["A", "B"]), mk(2, "Other", ["A", "C"]), mk(3, "stop b", ["B", "C"])],
      norm,
    );
    expect(d.get("A")).toBe("Far");
    expect(d.get("B")).toBe("Far");
    expect(d.has("C")).toBe(false);
  });

  it("keeps a loop terminus on the way back and not on the way out", () => {
    const d = computeStopDest(
      [
        at("canta", "Canta"),
        at("out", "Unirii"),
        at("east", "East"),
        at("far", "Far"),
        at("back", "Unirii"),
        at("west", "West"),
        at("quay", "Quay"),
        at("docks", "Docks"),
      ],
      [
        mk(0, "Canta", ["canta", "out", "east", "far", "back", "west", "canta"]),
        mk(1, "Quay", ["out", "east", "far", "quay"]),
        mk(2, "Docks", ["out", "east", "far", "docks"]),
      ],
      norm,
    );
    expect(d.get("out")).toBe("Far");
    expect(d.get("back")).toBe("Canta");
  });

  it("uses the shared place past a street, matching next stops by name", () => {
    const d = computeStopDest(
      [
        at("hub", "Hub"),
        at("s1", "Str. Bacinschi"),
        at("s2", "Str. Bacinschi"),
        at("sq1", "Square"),
        at("sq2", "Square"),
        at("a", "Dest A"),
        at("b", "Dest B"),
      ],
      [mk(0, "Dest A", ["hub", "s1", "sq1", "a"]), mk(1, "Dest B", ["hub", "s2", "sq2", "b"])],
      norm,
    );
    expect(d.get("hub")).toBe("Square");
  });

  it("keeps the first street when the shared run never reaches a place", () => {
    const d = computeStopDest(
      [at("hub", "Hub"), at("s1", "Str. Alpha"), at("s2", "Str. Alpha"), at("t1", "Str. Beta"), at("t2", "Str. Beta"), at("a", "Dest A"), at("b", "Dest B")],
      [mk(0, "Dest A", ["hub", "s1", "t1", "a"]), mk(1, "Dest B", ["hub", "s2", "t2", "b"])],
      norm,
    );
    expect(d.get("hub")).toBe("Str. Alpha");
  });

  it("omits a label when departures split evenly", () => {
    const d = computeStopDest(
      [at("h", "Hub"), at("n", "North"), at("s", "South")],
      [mk(0, "North", ["h", "n"]), mk(1, "South", ["h", "s"])],
      norm,
    );
    expect(d.has("h")).toBe(false);
  });
});

const dir = join(import.meta.dirname, "../fixtures/tranzy");
const have = existsSync(join(dir, "vehicles.json"));
const load = (n: string) => JSON.parse(readFileSync(join(dir, `${n}.json`), "utf8"));

describe.skipIf(!have)("stop destination labels on real data", () => {
  const { bundle } = buildStatic({
    routes: parseRows(RouteRow, load("routes"), "routes"),
    stops: parseRows(StopRow, load("stops"), "stops"),
    trips: parseRows(TripRow, load("trips"), "trips"),
    stopTimes: parseRows(StopTimeRow, load("stop_times"), "stop_times"),
    shapes: parseRows(ShapeRow, load("shapes"), "shapes"),
  });
  const dest = computeStopDest(bundle.stops, bundle.patterns, norm);

  it("never labels a stop with its own name", () => {
    expect(dest.size).toBeGreaterThan(100);
    for (const s of bundle.stops) {
      const d = dest.get(s.id);
      if (d) expect(norm(d)).not.toBe(norm(s.name));
    }
  });

  it("labels the two Piața Unirii platforms Canta and Tg. Cucu", () => {
    const labels = bundle.stops
      .filter((s) => s.name === "Piața Unirii")
      .map((s) => dest.get(s.id))
      .sort();
    expect(labels).toEqual(["Canta", "Tg. Cucu"]);
    expect(dest.get("7")).toBe("Canta");
    expect(dest.get("29")).toBe("Tg. Cucu");
  });

  it("gives same-named stops mostly differing labels", () => {
    const byName = new Map<string, string[]>();
    for (const s of bundle.stops) byName.set(s.name, [...(byName.get(s.name) ?? []), s.id]);
    let groups = 0;
    let distinct = 0;
    for (const ids of byName.values()) {
      const labels = ids.map((i) => dest.get(i)).filter((x): x is string => !!x);
      if (ids.length < 2 || labels.length < 2) continue;
      groups++;
      if (new Set(labels).size > 1) distinct++;
    }
    expect(groups).toBeGreaterThan(0);
    expect(distinct / groups).toBeGreaterThan(0.5);
  });
});

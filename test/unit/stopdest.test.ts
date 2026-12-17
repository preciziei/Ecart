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

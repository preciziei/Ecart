import type { PatternInfo, StopInfo } from "./types";

/**
 * Direction label per stop: the most frequent headsign among patterns that leave the stop
 * (the stop is not their last), ignoring headsigns that just repeat the stop's own name.
 * Stops with no qualifying headsign get no entry.
 */
export function computeStopDest(
  stops: StopInfo[],
  patterns: PatternInfo[],
  norm: (s: string) => string,
): Map<string, string> {
  const names = new Map(stops.map((s) => [s.id, norm(s.name)]));
  const counts = new Map<string, Map<string, number>>();
  for (const p of patterns) {
    const head = p.headsign.trim();
    if (!head) continue;
    const nh = norm(head);
    for (let i = 0; i < p.stops.length - 1; i++) {
      const sid = p.stops[i];
      if (names.get(sid) === nh) continue;
      let m = counts.get(sid);
      if (!m) counts.set(sid, (m = new Map()));
      m.set(head, (m.get(head) ?? 0) + 1);
    }
  }
  const out = new Map<string, string>();
  for (const [sid, m] of counts) {
    let best = "";
    let n = 0;
    for (const [h, c] of m) {
      if (c > n || (c === n && h < best)) {
        best = h;
        n = c;
      }
    }
    if (best) out.set(sid, best);
  }
  return out;
}

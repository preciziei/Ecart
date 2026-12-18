import type { PatternInfo, StopInfo } from "./types";

/** Street-prefixed stop names are a poor direction hint when a real place follows. Checked after `norm`. */
const STREET = /^(?:str\.|strada|sos\.|șos\.|şos\.|b-dul|aleea|calea)(?:\s|$)/;

type Dep = { head: string; ids: string[]; from: number; loopOut: boolean };

/**
 * Direction label per stop.
 *
 * Departures are grouped by the next stop's name. The group is kept only when it
 * is at least half of them and strictly the largest. A headsign is used only as a
 * strict majority of that group. Headsigns that repeat the stop's own name are
 * ignored. A loop (same normalized name at both ends) contributes its headsign
 * only on the return half of the stop list, and those outbound trips still count
 * against the majority, so one other destination cannot speak for the flow.
 * Otherwise the label is the furthest place every route in the group still
 * shares, skipping street names (`Str.`, `Sos.`, `B-dul`, `Aleea`, `Calea`).
 * When the shared run is only streets, the first one is kept. No entry when no
 * direction dominates.
 */
export function computeStopDest(
  stops: StopInfo[],
  patterns: PatternInfo[],
  norm: (s: string) => string,
): Map<string, string> {
  const names = new Map(stops.map((s) => [s.id, s.name]));
  const normName = new Map(stops.map((s) => [s.id, norm(s.name)]));
  const deps = new Map<string, Dep[]>();

  for (const p of patterns) {
    const ids = p.stops;
    const span = ids.length - 1;
    if (span < 1) continue;
    const first = normName.get(ids[0]) ?? "";
    const last = normName.get(ids[span]) ?? "";
    const loop = !!first && first === last;
    const head = p.headsign.trim();
    for (let i = 0; i < span; i++) {
      const sid = ids[i];
      if (!names.has(sid)) continue;
      const dep: Dep = { head, ids, from: i + 1, loopOut: loop && i / span < 0.5 };
      const list = deps.get(sid);
      if (list) list.push(dep);
      else deps.set(sid, [dep]);
    }
  }

  const out = new Map<string, string>();
  for (const [sid, list] of deps) {
    const own = normName.get(sid) ?? "";
    const group = dominant(list, names, norm);
    if (!group) continue;
    const head = majorityHead(group, own, norm);
    const label = head || sharedPlace(group, own, names, norm);
    if (label && norm(label) !== own) out.set(sid, label);
  }
  return out;
}

function isStreet(normName: string): boolean {
  return STREET.test(normName);
}

/** Largest next-stop group, if it has at least half the departures and beats the runner-up. */
function dominant(list: Dep[], names: Map<string, string>, norm: (s: string) => string): Dep[] | null {
  const by = new Map<string, Dep[]>();
  for (const d of list) {
    const next = names.get(d.ids[d.from]);
    if (!next) continue;
    const key = norm(next);
    if (!key) continue;
    const arr = by.get(key);
    if (arr) arr.push(d);
    else by.set(key, [d]);
  }
  let bestKey = "";
  let best: Dep[] | null = null;
  let second = 0;
  for (const [key, arr] of by) {
    if (!best || arr.length > best.length || (arr.length === best.length && key < bestKey)) {
      if (best) second = Math.max(second, best.length);
      best = arr;
      bestKey = key;
    } else if (arr.length > second) {
      second = arr.length;
    }
  }
  if (!best || best.length * 2 < list.length || best.length <= second) return null;
  return best;
}

/**
 * Strict majority headsign. Own-name headsigns are dropped. Loop headsigns on the
 * way out do not vote, but they stay in the pool so they can block a weak label.
 */
function majorityHead(group: Dep[], own: string, norm: (s: string) => string): string {
  const counts = new Map<string, number>();
  let pool = 0;
  for (const d of group) {
    if (!d.head || norm(d.head) === own) continue;
    pool++;
    if (d.loopOut) continue;
    counts.set(d.head, (counts.get(d.head) ?? 0) + 1);
  }
  let best = "";
  let n = 0;
  for (const [h, c] of counts) {
    if (c > n || (c === n && h < best)) {
      best = h;
      n = c;
    }
  }
  return best && n * 2 > pool ? best : "";
}

/** Furthest stop name shared by the whole group. A later real place replaces a street. */
function sharedPlace(group: Dep[], own: string, names: Map<string, string>, norm: (s: string) => string): string {
  let fallback = "";
  for (let j = 0; ; j++) {
    const counts = new Map<string, { n: number; name: string }>();
    for (const d of group) {
      const name = names.get(d.ids[d.from + j] ?? "");
      if (!name) continue;
      const key = norm(name);
      if (!key) continue;
      const rec = counts.get(key);
      if (!rec) counts.set(key, { n: 1, name });
      else {
        rec.n++;
        if (name.length < rec.name.length || (name.length === rec.name.length && name < rec.name)) rec.name = name;
      }
    }
    let top: { n: number; name: string } | null = null;
    for (const rec of counts.values()) if (!top || rec.n > top.n) top = rec;
    if (!top || top.n < group.length) break;
    const key = norm(top.name);
    if (key === own) continue;
    if (!isStreet(key)) fallback = top.name;
    else if (!fallback) fallback = top.name;
  }
  return fallback;
}

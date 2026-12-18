import type { RouteInfo } from "../../shared/types";

/** Lowercase, strip diacritics (both cedilla and comma-below forms of ș/ț). */
export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}

/** "#rrggbb" or "rrggbb" -> black or white, whichever reads better on it. */
export function onColor(hex: string): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 6 ? h : "1565c0", 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? "#000000" : "#ffffff";
}

export type RouteKind = "tram" | "bus" | "trolleybus";

/**
 * Tranzy parks trams on route 65 and buses on route 59. Those ids are not service lines,
 * and they are also absent from the timetable, so the map would otherwise print the raw id.
 */
const GARAGE_ROUTES = new Set(["59", "65"]);

export function isGarageRoute(routeId: string, short?: string): boolean {
  if (GARAGE_ROUTES.has(routeId)) return true;
  const name = short?.trim();
  return !!name && GARAGE_ROUTES.has(name);
}

/**
 * A route id the timetable does not know (Tranzy uses 75). Absent from the bundle, so there is
 * no short name. Once the id shows up in a later bundle it is a normal line.
 */
export function isUnknownRoute(routeId: string, short?: string): boolean {
  if (!routeId || isGarageRoute(routeId, short)) return false;
  return !short?.trim();
}

/** Glyph on the map dot. Garage vehicles share G, unknown routes share CS, instead of the raw id. */
export function markerText(routeId: string, short?: string): string {
  if (isGarageRoute(routeId, short)) return "G";
  if (isUnknownRoute(routeId, short)) return "CS";
  return short ?? routeId ?? "?";
}

export function routeKind(r: Pick<RouteInfo, "type">): RouteKind {
  if (r.type === 0) return "tram";
  if (r.type === 11) return "trolleybus";
  return "bus";
}

/** Official tram colors, by line number. */
const TRAM_COLORS: Record<string, string> = {
  "1": "ec008c",
  "3": "00a650",
  "5": "e77817",
  "6": "f9c0c1",
  "7": "2e3092",
  "8": "d2e288",
  "9": "4ea391",
  "11": "f05b72",
  "13": "00adef",
};

/** Primary bus lines are purple. */
const PRIMARY_BUSES = new Set(
  "18 19 20 23 23b 27 28 29 30 30b 36 41 42 43 43c 44 46 47 48 50 52 53 54 101 102 103 104 202 203 301 401 501 501b 502 503 503b 601 701 702 801 802 802b 901 902".split(" "),
);
const PRIMARY_BUS_COLOR = "a2238e";
const DEFAULT_LINE_COLOR = "1565c0";

/** The app's own color for a line, ignoring whatever the feed reports (it is often black). */
export function lineColor(r: Pick<RouteInfo, "short" | "type">): string {
  const short = r.short.trim().toLowerCase().replace(/\.$/, "");
  if (r.type === 0) return TRAM_COLORS[short] ?? DEFAULT_LINE_COLOR;
  if (r.type === 3 && PRIMARY_BUSES.has(short)) return PRIMARY_BUS_COLOR;
  return DEFAULT_LINE_COLOR;
}

export function etaMinutes(sec: number): number {
  return Math.max(0, Math.round(sec / 60));
}

/** Under this, a countdown reads as "now" instead of a minute count. */
export const ETA_NOW_SEC = 45;

/** Compact duration for countdowns: "3 min", "1 h 5 min". `now` is shown for under {@link ETA_NOW_SEC}. */
export function fmtEta(sec: number, nowLabel: string): string {
  if (sec < ETA_NOW_SEC) return nowLabel;
  const m = etaMinutes(sec);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

export function fmtAge(sec: number): string {
  if (sec < 60) return `${Math.max(0, Math.round(sec))} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.round(m / 60)} h`;
}

export function fmtDist(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

export function hexToCss(hex: string): string {
  return hex.startsWith("#") ? hex : `#${hex}`;
}

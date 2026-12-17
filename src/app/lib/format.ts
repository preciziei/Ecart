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

export function routeKind(r: Pick<RouteInfo, "type">): RouteKind {
  if (r.type === 0) return "tram";
  if (r.type === 11) return "trolleybus";
  return "bus";
}

export function etaMinutes(sec: number): number {
  return Math.max(0, Math.round(sec / 60));
}

/** Compact duration for countdowns: "3 min", "1 h 5 min". `now` is shown for under 45 s. */
export function fmtEta(sec: number, nowLabel: string): string {
  if (sec < 45) return nowLabel;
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

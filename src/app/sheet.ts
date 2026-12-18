export type Detent = "collapsed" | "half" | "expanded";

/** Visible pixels when the sheet is closed down to its handle. */
export const COLLAPSED_PX = 48;

/** A flick faster than this moves one detent instead of settling on the nearest. px per ms. */
export const FLICK_PX_PER_MS = 0.6;

const ORDER: Detent[] = ["collapsed", "half", "expanded"];

/** Pixel height of each detent for the current slot. Never taller than the slot. */
export function sheetDetents(slot: number): Record<Detent, number> {
  const expanded = Math.max(0, Math.round(slot));
  const collapsed = Math.min(COLLAPSED_PX, expanded);
  const half = Math.max(collapsed, Math.min(expanded, Math.round(expanded * 0.5)));
  return { collapsed, half, expanded };
}

export function detentVisible(detent: Detent, slot: number): number {
  return sheetDetents(slot)[detent];
}

/**
 * Where a drag ends. `visible` is how much of the sheet is showing.
 * `velocity` is px/ms, positive when the sheet is moving up.
 * A flick moves one detent from the release position. A slow drag lands on the nearest.
 */
export function settleSheet(visible: number, velocity: number, detents: Record<Detent, number>): Detent {
  const px = Math.min(detents.expanded, Math.max(detents.collapsed, visible));
  let from: Detent = "collapsed";
  let dist = Infinity;
  for (const d of ORDER) {
    const dd = Math.abs(detents[d] - px);
    if (dd < dist) {
      dist = dd;
      from = d;
    }
  }
  if (Math.abs(velocity) < FLICK_PX_PER_MS) return from;
  const i = ORDER.indexOf(from);
  const step = velocity > 0 ? Math.min(ORDER.length - 1, i + 1) : Math.max(0, i - 1);
  return ORDER[step]!;
}

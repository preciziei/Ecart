/** Phone sheet heights. `collapsed` only hides the desktop side panel. */
export type Detent = "collapsed" | "small" | "big";

/** Lowest phone sheet, as a fraction of the area above the nav. */
export const SMALL_FRAC = 0.38;
/** Tall phone sheet. The rest of that area stays map. */
export const BIG_FRAC = 0.72;
/** Small is at least this tall when the slot allows it. */
export const SMALL_MIN_PX = 160;
/** Map kept visible above either phone sheet. */
export const MAP_PEEK_PX = 140;

/** A flick faster than this moves one detent instead of settling on the nearest. px per ms. */
export const FLICK_PX_PER_MS = 0.6;

const ORDER = ["small", "big"] as const;

/** Pixel height of each phone detent. Neither reaches the top of the slot. */
export function sheetDetents(slot: number): Record<"small" | "big", number> {
  const room = Math.max(0, Math.round(slot));
  const cap = Math.max(0, room - MAP_PEEK_PX);
  const small = Math.min(cap, Math.max(Math.min(SMALL_MIN_PX, cap), Math.round(room * SMALL_FRAC)));
  const big = Math.min(cap, Math.max(small, Math.round(room * BIG_FRAC)));
  return { small, big };
}

export function detentVisible(detent: Detent, slot: number): number {
  const d = sheetDetents(slot);
  return detent === "big" ? d.big : d.small;
}

/**
 * Where a drag ends. `visible` is how much of the sheet is showing.
 * `velocity` is px/ms, positive when the sheet is moving up.
 * A flick moves one detent from the release position. A slow drag lands on the nearest.
 */
export function settleSheet(
  visible: number,
  velocity: number,
  detents: Record<"small" | "big", number>,
): "small" | "big" {
  const px = Math.min(detents.big, Math.max(detents.small, visible));
  let from: "small" | "big" = "small";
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

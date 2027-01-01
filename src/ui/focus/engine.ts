// Spatial navigation over rectangles (ST-B, STEAM.md §3.3). Pure: no DOM. From the focused rectangle, the best
// candidate in the pressed direction is the one with the lowest score = distance along the direction (gap between
// edges) + 2 × gap on the cross axis + 0.25 × cross-axis centre offset. A candidate must lie in the direction's
// half-plane (its centre beyond the focused centre, its far edge beyond the focused far edge). No wrap.
export type NavDir = 'up' | 'down' | 'left' | 'right';

export interface Rect { left: number; top: number; right: number; bottom: number }

const cx = (r: Rect) => (r.left + r.right) / 2;
const cy = (r: Rect) => (r.top + r.bottom) / 2;
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.max(a0, b0) - Math.min(a1, b1));

/** Score of moving from `from` to `to` in `dir`, or null when `to` is not in that direction. Lower is better. */
export function navScore(from: Rect, to: Rect, dir: NavDir): number | null {
  const horizontal = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  const fc = horizontal ? cx(from) : cy(from);
  const tc = horizontal ? cx(to) : cy(to);
  if ((tc - fc) * sign <= 1) return null;
  const fFar = horizontal ? (sign > 0 ? from.right : from.left) : (sign > 0 ? from.bottom : from.top);
  const tFar = horizontal ? (sign > 0 ? to.right : to.left) : (sign > 0 ? to.bottom : to.top);
  if ((tFar - fFar) * sign <= 0) return null;
  const tNear = horizontal ? (sign > 0 ? to.left : to.right) : (sign > 0 ? to.top : to.bottom);
  const primary = Math.max(0, (tNear - fFar) * sign);
  const crossGap = horizontal ? gap(from.top, from.bottom, to.top, to.bottom) : gap(from.left, from.right, to.left, to.right);
  const crossOff = Math.abs(horizontal ? cy(to) - cy(from) : cx(to) - cx(from));
  return primary + crossGap * 2 + crossOff * 0.25;
}

/** Index of the best candidate in `dir`, or -1. */
export function pickInDirection(from: Rect, dir: NavDir, cands: readonly Rect[]): number {
  let best = -1;
  let bestS = Infinity;
  cands.forEach((r, i) => {
    const s = navScore(from, r, dir);
    if (s !== null && s < bestS) { bestS = s; best = i; }
  });
  return best;
}

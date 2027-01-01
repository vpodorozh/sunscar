// MAPS2 §5.1 water shapes as distance fields (render only): terrain carve and tint, prop / flora exclusion, reeds at
// the shore. Signed distance: negative inside water, 0 on the shoreline, positive outside (world units, approximate
// for ellipses, which is all the callers need).
import type { WaterDef } from './looks';

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export interface WaterHit { d: number; depth: number; mud: boolean }

/** Nearest water shape to (x, z): signed distance, its depth and whether it is a mud channel. */
export function waterAt(w: WaterDef | undefined, x: number, z: number, out: WaterHit = { d: Infinity, depth: 0, mud: false }): WaterHit {
  out.d = Infinity; out.depth = 0; out.mud = false;
  if (!w) return out;
  for (const [cx, cz, rx, rz, depth] of w.pools) {
    const k = Math.hypot((x - cx) / rx, (z - cz) / rz);
    const d = (k - 1) * Math.min(rx, rz);
    if (d < out.d) { out.d = d; out.depth = depth; out.mud = false; }
  }
  for (const c of w.channels) {
    const p = c.pts;
    let best = Infinity;
    for (let i = 1; i < p.length; i++) best = Math.min(best, segDist(x, z, p[i - 1]![0], p[i - 1]![1], p[i]![0], p[i]![1]));
    const d = best - c.half;
    if (d < out.d) { out.d = d; out.depth = c.depth; out.mud = c.mud; }
  }
  return out;
}

/** Signed distance to the nearest non-mud water (mud beds are dry ground for props). */
export function wetDistance(w: WaterDef | undefined, x: number, z: number): number {
  if (!w) return Infinity;
  let best = Infinity;
  for (const [cx, cz, rx, rz] of w.pools) best = Math.min(best, (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz));
  for (const c of w.channels) {
    if (c.mud) continue;
    const p = c.pts;
    let d = Infinity;
    for (let i = 1; i < p.length; i++) d = Math.min(d, segDist(x, z, p[i - 1]![0], p[i - 1]![1], p[i]![0], p[i]![1]));
    best = Math.min(best, d - c.half);
  }
  return best;
}

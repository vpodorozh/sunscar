// Polyline arc-length math for lanes.
import type { Vec2 } from './types';
import { clamp } from './math';

export interface Path {
  points: Vec2[];
  cum: number[]; // cumulative length at each point
  length: number;
}

export function buildPath(points: Vec2[]): Path {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cum.push(cum[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  return { points, cum, length: cum[cum.length - 1]! };
}

export function polylineLength(points: Vec2[]): number {
  return buildPath(points).length;
}

function segmentIndex(p: Path, d: number): number {
  // binary search for the segment containing d
  let lo = 0;
  let hi = p.points.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (p.cum[mid]! <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Point at arc length d (clamped to [0, length]). Writes into out if given. */
export function pointAt(p: Path, d: number, out: Vec2 = { x: 0, z: 0 }): Vec2 {
  const dd = clamp(d, 0, p.length);
  const i = segmentIndex(p, dd);
  const a = p.points[i]!;
  const b = p.points[i + 1]!;
  const segLen = p.cum[i + 1]! - p.cum[i]!;
  const t = segLen > 0 ? (dd - p.cum[i]!) / segLen : 0;
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

/** Unit left-normal of the segment at arc length d (rotate direction +90° in XZ). */
export function normalAt(p: Path, d: number, out: Vec2 = { x: 0, z: 0 }): Vec2 {
  const dd = clamp(d, 0, p.length);
  const i = segmentIndex(p, dd);
  const a = p.points[i]!;
  const b = p.points[i + 1]!;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  out.x = -(b.z - a.z) / len;
  out.z = (b.x - a.x) / len;
  return out;
}

/** Unit direction of travel at arc length d. */
export function directionAt(p: Path, d: number, out: Vec2 = { x: 0, z: 0 }): Vec2 {
  const dd = clamp(d, 0, p.length);
  const i = segmentIndex(p, dd);
  const a = p.points[i]!;
  const b = p.points[i + 1]!;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  out.x = (b.x - a.x) / len;
  out.z = (b.z - a.z) / len;
  return out;
}

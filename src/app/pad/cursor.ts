// Screen-space pad cursor (ST-B, STEAM.md §3.2). Pure math: the pad feature projects pads / enemies to screen points
// and feeds them in; this module moves the cursor, snaps it to pads, jumps pad to pad with the d-pad and reports
// how much the camera should follow at the screen edge. Unit-tested in tests/unit/pad-cursor.test.ts.
import type { PadDir } from './state';

export const CURSOR = {
  /** Full-deflection speed (CSS px / s) at cursor speed 1. */
  speed: 950,
  /** Speed factor while over a pad (sticky aim). */
  friction: 0.5,
  /** Pull towards the snapped pad while the stick rests (1/s, exponential). */
  magnet: 14,
  /** Stick magnitude below which the cursor counts as resting. */
  rest: 0.12,
  /** Outer band (fraction of the viewport) where the camera follows the cursor. */
  edge: 0.12,
  /** Snap radius multiplier on the projected PAD_PICK_RADIUS (STEAM.md: 1.5×). */
  snapMul: 1.5,
  /** Cannon aim assist: an enemy within this many px of the cursor takes the shot. */
  assistPx: 56,
  /** Cursor keeps this far from the viewport border. */
  margin: 6,
} as const;

export interface ScreenTarget { id: number; x: number; y: number; r: number }
export interface Point { x: number; y: number }

/** Nearest target whose (radius × snapMul) contains the point, or null. */
export function snapTarget(p: Point, targets: readonly ScreenTarget[], mul: number = CURSOR.snapMul): ScreenTarget | null {
  let best: ScreenTarget | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d <= t.r * mul && d < bestD) { bestD = d; best = t; }
  }
  return best;
}

const DIR_VEC: Record<PadDir, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

/**
 * D-pad jump: the best target inside the 90° cone (±45°) around `dir`, seen from `from`. Score = distance, with an
 * angular penalty so a target straight ahead beats a nearer one at the cone's edge. `skip` excludes the current pad.
 */
export function jumpTarget(from: Point, dir: PadDir, targets: readonly ScreenTarget[], skip: number | null = null): ScreenTarget | null {
  const v = DIR_VEC[dir];
  let best: ScreenTarget | null = null;
  let bestS = Infinity;
  for (const t of targets) {
    if (t.id === skip) continue;
    const dx = t.x - from.x;
    const dy = t.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) continue;
    const along = (dx * v.x + dy * v.y) / d; // cos of the angle to the direction
    if (along < Math.SQRT1_2 - 1e-9) continue; // outside ±45°
    const s = d * (1 + (1 - along) * 2);
    if (s < bestS) { bestS = s; best = t; }
  }
  return best;
}

/** Enemy (or any point) nearest to p within `radius`, or null. */
export function assistPoint(p: Point, pts: readonly Point[], radius: number = CURSOR.assistPx): Point | null {
  let best: Point | null = null;
  let bestD = radius;
  for (const q of pts) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) { bestD = d; best = q; }
  }
  return best;
}

export interface CursorStep {
  /** Camera follow, -1..1 per axis (screen right / down); 0 when the cursor is not pushing into the edge band. */
  panX: number;
  panY: number;
}

export class PadCursor {
  x = 0;
  y = 0;
  private placed = false;

  /** Put the cursor somewhere (first use: the viewport centre). */
  place(x: number, y: number): void { this.x = x; this.y = y; this.placed = true; }
  get isPlaced(): boolean { return this.placed; }

  /**
   * Move by the left stick. `snap` is the pad currently under the cursor (sticky speed, and the magnet pulls the
   * cursor onto it while the stick rests). Returns the camera follow amount for the edge band.
   */
  step(dt: number, lx: number, ly: number, speedMul: number, w: number, h: number, snap: Point | null): CursorStep {
    if (!this.placed) this.place(w / 2, h / 2);
    const mag = Math.hypot(lx, ly);
    const k = CURSOR.speed * speedMul * (snap ? CURSOR.friction : 1) * dt;
    this.x += lx * k;
    this.y += ly * k;
    if (snap && mag < CURSOR.rest) {
      const a = 1 - Math.exp(-CURSOR.magnet * dt);
      this.x += (snap.x - this.x) * a;
      this.y += (snap.y - this.y) * a;
    }
    const m = CURSOR.margin;
    this.x = Math.min(w - m, Math.max(m, this.x));
    this.y = Math.min(h - m, Math.max(m, this.y));
    const ex = w * CURSOR.edge;
    const ey = h * CURSOR.edge;
    let panX = 0;
    let panY = 0;
    if (this.x < ex && lx < 0) panX = -((ex - this.x) / ex) * -lx;
    else if (this.x > w - ex && lx > 0) panX = ((this.x - (w - ex)) / ex) * lx;
    if (this.y < ey && ly < 0) panY = -((ey - this.y) / ey) * -ly;
    else if (this.y > h - ey && ly > 0) panY = ((this.y - (h - ey)) / ey) * ly;
    return { panX, panY };
  }
}

// Pure touch gesture recognizer (MOBILE §A1). No DOM: feed it pointer samples with timestamps (ms),
// it calls back into a handler. `input.ts` wires it to the canvas and maps callbacks to game/camera actions.

export const TAP_SLOP_PX = 10;
export const HOLD_MS = 250;
export const TWIST_DEADZONE = (6 * Math.PI) / 180;

export interface GestureHandler {
  /** 1 finger, barely moved, released. */
  tap(x: number, y: number): void;
  /** 1-finger pan: keep the ground point under (px,py) under (x,y). */
  pan(px: number, py: number, x: number, y: number): void;
  holdStart(x: number, y: number): void;
  holdMove(x: number, y: number): void;
  holdEnd(): void;
  /** Aim mode (orbital targeting): finger position while down. */
  aimMove(x: number, y: number): void;
  /** Aim released: commit = cast at (x,y); false when cancelled (second finger / pointercancel). */
  aimEnd(x: number, y: number, commit: boolean): void;
  /**
   * Two-finger transform since the previous sample: centroid (pcx,pcy) → (cx,cy), distance ratio
   * `scale` = d1/d0 (>1 = fingers apart), `rotation` radians (screen, clockwise positive), 0 inside the dead zone.
   */
  transform(pcx: number, pcy: number, cx: number, cy: number, scale: number, rotation: number): void;
}

export interface DownOptions {
  /** Hold-fire may start (finger on open ground, not targeting/armed). */
  holdAllowed: boolean;
  /** Orbital aim: reticle follows, cast on release, never pans. */
  aim: boolean;
}

type Mode = 'idle' | 'pending' | 'pan' | 'hold' | 'aim' | 'multi' | 'locked';

interface Pt { id: number; x: number; y: number }

export class GestureRecognizer {
  mode: Mode = 'idle';
  private readonly pts = new Map<number, Pt>();
  private primary = -1;
  private x0 = 0;
  private y0 = 0;
  private t0 = 0;
  private lx = 0;
  private ly = 0;
  private holdAllowed = false;
  // two-finger state
  private a = -1;
  private b = -1;
  private pcx = 0;
  private pcy = 0;
  private pd = 1;
  private pang = 0;
  private twistAcc = 0;
  private twisting = false;

  constructor(private readonly h: GestureHandler) {}

  get active(): number { return this.pts.size; }

  down(id: number, x: number, y: number, t: number, opts: DownOptions): void {
    if (this.pts.has(id)) return;
    this.pts.set(id, { id, x, y });
    if (this.mode === 'locked') return;
    if (this.pts.size === 1) {
      this.primary = id;
      this.x0 = this.lx = x;
      this.y0 = this.ly = y;
      this.t0 = t;
      this.holdAllowed = opts.holdAllowed && !opts.aim;
      if (opts.aim) { this.mode = 'aim'; this.h.aimMove(x, y); } else this.mode = 'pending';
      return;
    }
    if (this.mode === 'multi') return; // third+ finger: ignored
    // second finger: cancel whatever the first one was doing
    if (this.mode === 'hold') this.h.holdEnd();
    else if (this.mode === 'aim') this.h.aimEnd(this.lx, this.ly, false);
    this.mode = 'multi';
    const ids = [...this.pts.keys()];
    this.a = this.primary;
    this.b = ids.find((k) => k !== this.primary) ?? id;
    this.twistAcc = 0;
    this.twisting = false;
    this.sampleTwo();
  }

  move(id: number, x: number, y: number, t: number): void {
    const p = this.pts.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    switch (this.mode) {
      case 'pending': {
        if (id !== this.primary) return;
        this.tick(t);
        if ((this.mode as Mode) === 'hold') { this.h.holdMove(x, y); break; }
        if (Math.hypot(x - this.x0, y - this.y0) > TAP_SLOP_PX) {
          this.mode = 'pan';
          this.h.pan(this.x0, this.y0, x, y);
        }
        break;
      }
      case 'pan':
        if (id !== this.primary) return;
        this.h.pan(this.lx, this.ly, x, y);
        break;
      case 'hold':
        if (id === this.primary) this.h.holdMove(x, y);
        break;
      case 'aim':
        if (id === this.primary) this.h.aimMove(x, y);
        break;
      case 'multi':
        if (id === this.a || id === this.b) this.twoMove();
        break;
      default:
        return;
    }
    if (id === this.primary) { this.lx = x; this.ly = y; }
  }

  up(id: number, x: number, y: number, t: number): void {
    const p = this.pts.get(id);
    if (!p) return;
    p.x = x;
    p.y = y;
    switch (this.mode) {
      case 'pending':
        if (id === this.primary) {
          if (Math.hypot(x - this.x0, y - this.y0) <= TAP_SLOP_PX && (t - this.t0 < HOLD_MS || !this.holdAllowed)) this.h.tap(x, y);
        }
        break;
      case 'hold':
        if (id === this.primary) this.h.holdEnd();
        break;
      case 'aim':
        if (id === this.primary) this.h.aimEnd(x, y, true);
        break;
      default:
        break;
    }
    this.pts.delete(id);
    if (this.pts.size === 0) { this.mode = 'idle'; this.primary = -1; return; }
    // leaving 2-finger mode (or a finger lifting mid-gesture): wait for all fingers up
    this.mode = 'locked';
  }

  /** pointercancel / blur / page hidden: drop everything without acting. */
  cancel(): void {
    if (this.mode === 'hold') this.h.holdEnd();
    else if (this.mode === 'aim') this.h.aimEnd(this.lx, this.ly, false);
    this.pts.clear();
    this.mode = 'idle';
    this.primary = -1;
  }

  /** Time advance (also called per frame): promotes a still finger to hold-fire after HOLD_MS. */
  tick(t: number): void {
    if (this.mode !== 'pending' || !this.holdAllowed) return;
    if (t - this.t0 >= HOLD_MS) {
      this.mode = 'hold';
      const p = this.pts.get(this.primary)!;
      this.h.holdStart(p.x, p.y);
    }
  }

  private sampleTwo(): void {
    const A = this.pts.get(this.a)!;
    const B = this.pts.get(this.b)!;
    this.pcx = (A.x + B.x) / 2;
    this.pcy = (A.y + B.y) / 2;
    this.pd = Math.max(1, Math.hypot(B.x - A.x, B.y - A.y));
    this.pang = Math.atan2(B.y - A.y, B.x - A.x);
  }

  private twoMove(): void {
    const A = this.pts.get(this.a)!;
    const B = this.pts.get(this.b)!;
    const cx = (A.x + B.x) / 2;
    const cy = (A.y + B.y) / 2;
    const d = Math.max(1, Math.hypot(B.x - A.x, B.y - A.y));
    const ang = Math.atan2(B.y - A.y, B.x - A.x);
    let da = ang - this.pang;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    let rot = 0;
    if (this.twisting) rot = da;
    else {
      this.twistAcc += da;
      if (Math.abs(this.twistAcc) > TWIST_DEADZONE) { this.twisting = true; rot = this.twistAcc; }
    }
    this.h.transform(this.pcx, this.pcy, cx, cy, d / this.pd, rot);
    this.pcx = cx; this.pcy = cy; this.pd = d; this.pang = ang;
  }
}

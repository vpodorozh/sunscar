// Hit-stop scheduler + slow-mo (DESIGN §10.2). Pure: time is passed in (seconds of real time).
//
// Rules: a new request replaces the current one only if longer; min 250 ms gap between freezes
// (boss requests exempt); total freeze ≤ 160 ms in any 2 s window; disabled when game speed > 2 or nofx.

export const HITSTOP = {
  minGap: 0.25,
  window: 2,
  budget: 0.16,
} as const;

interface Interval { start: number; end: number }

export interface HitStopRequest {
  /** seconds */
  duration: number;
  boss?: boolean;
  /** current game speed; > 2 disables */
  speed?: number;
}

export class HitStop {
  enabled = true;
  private now = 0;
  private current: Interval | null = null;
  private history: Interval[] = [];
  private lastEnd = -Infinity;
  // slow-mo
  private slowT = 0;
  private slowDur = 0;
  private slowScale = 1;

  /** Current clock (seconds). */
  get time(): number { return this.now; }

  /** Advance the real-time clock. */
  update(dt: number): void {
    this.now += Math.max(0, dt);
    if (this.current && this.now >= this.current.end) {
      this.lastEnd = this.current.end;
      this.current = null;
    }
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    // drop history older than the window
    while (this.history.length && this.history[0]!.end < this.now - HITSTOP.window) this.history.shift();
  }

  /** True while the sim must not advance. */
  get frozen(): boolean {
    return this.current !== null && this.now < this.current.end;
  }

  /** Seconds remaining in the current freeze. */
  get remaining(): number {
    return this.current ? Math.max(0, this.current.end - this.now) : 0;
  }

  /** Freeze time used inside the last `window` seconds (including the ongoing freeze up to now + its planned end). */
  usedInWindow(): number {
    const from = this.now - HITSTOP.window;
    let used = 0;
    for (const iv of this.history) {
      if (iv === this.current) continue;
      used += Math.max(0, iv.end - Math.max(iv.start, from));
    }
    return used;
  }

  /** Request a freeze. Returns the applied duration in seconds (0 when rejected). */
  request(req: HitStopRequest): number {
    if (!this.enabled) return 0;
    if ((req.speed ?? 1) > 2) return 0;
    const dur = Math.max(0, req.duration);
    if (dur <= 0) return 0;
    const cur = this.current && this.now < this.current.end ? this.current : null;
    if (cur) {
      if (this.now + dur <= cur.end) return 0; // not longer → ignore
    } else if (!req.boss && this.now - this.lastEnd < HITSTOP.minGap) {
      return 0;
    }
    // budget: past freezes in the window + the current freeze's elapsed part + the new freeze
    const elapsedCur = cur ? this.now - cur.start : 0;
    const allowed = HITSTOP.budget - this.usedInWindow() - elapsedCur;
    const applied = Math.min(dur, allowed);
    if (applied <= (cur ? cur.end - this.now : 0) + 1e-6) return 0;
    if (cur) {
      cur.end = this.now + applied;
    } else {
      const iv = { start: this.now, end: this.now + applied };
      this.current = iv;
      this.history.push(iv);
    }
    return applied;
  }

  /** Slow-mo: time scale `scale` easing back to 1 over `duration` seconds. */
  slowmo(scale: number, duration: number): void {
    if (!this.enabled) return;
    this.slowScale = scale;
    this.slowDur = duration;
    this.slowT = duration;
  }

  /** Current sim time-scale multiplier (1 = normal). */
  get timeScale(): number {
    if (this.slowT <= 0 || this.slowDur <= 0) return 1;
    const k = 1 - this.slowT / this.slowDur; // 0 → 1
    const e = k * k; // ease-in back to normal speed
    return this.slowScale + (1 - this.slowScale) * e;
  }

  reset(): void {
    this.current = null;
    this.history = [];
    this.lastEnd = -Infinity;
    this.slowT = 0;
  }
}

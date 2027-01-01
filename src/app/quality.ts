// Adaptive quality ladder (DESIGN §13): if the 2 s average frame time exceeds 18 ms, step down:
// DPR 1.5 → DPR 1 → shadows off → bloom off. Never steps back up within a session.

export type QualityStep = 'dpr1.5' | 'dpr1' | 'shadows' | 'bloom';

export interface QualityTarget {
  pixelRatio: number;
  setPixelRatio(n: number): void;
  setShadows(on: boolean): void;
  setBloom(on: boolean): void;
}

export class QualityLadder {
  private acc = 0;
  private n = 0;
  private window = 0;
  private grace = 3; // ignore the first seconds (shader compiles)
  level = 0;
  readonly log: QualityStep[] = [];

  constructor(private readonly target: QualityTarget, private readonly thresholdMs = 18) {}

  /** Feed the real frame interval (seconds). Only call while the game is visible and running. */
  sample(dt: number): void {
    if (this.grace > 0) { this.grace -= dt; return; }
    if (dt > 0.25) return; // tab switch / hitch
    this.acc += dt;
    this.n++;
    this.window += dt;
    if (this.window < 2) return;
    const avgMs = (this.acc / this.n) * 1000;
    this.acc = 0; this.n = 0; this.window = 0;
    if (avgMs > this.thresholdMs) this.stepDown();
  }

  private stepDown(): void {
    const t = this.target;
    while (this.level < 4) {
      this.level++;
      if (this.level === 1 && t.pixelRatio > 1.5) { t.setPixelRatio(1.5); this.log.push('dpr1.5'); this.grace = 1; return; }
      if (this.level === 2 && t.pixelRatio > 1) { t.setPixelRatio(1); this.log.push('dpr1'); this.grace = 1; return; }
      if (this.level === 3) { t.setShadows(false); this.log.push('shadows'); this.grace = 1; return; }
      if (this.level === 4) { t.setBloom(false); this.log.push('bloom'); return; }
    }
  }
}

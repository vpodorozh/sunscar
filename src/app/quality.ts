// Adaptive quality ladder (DESIGN §13, MOBILE §A4): if the 2 s average frame time exceeds the tier threshold,
// step down: DPR 1.5 → DPR 1.25 → DPR 1 → shadows off → bloom off → particle caps ×0.5.
// Steps the preset already applied are skipped. Never steps back up within a session; DPR never below 1.

export type QualityStep = 'dpr1.5' | 'dpr1.25' | 'dpr1' | 'shadows' | 'bloom' | 'particles';

export interface QualityTarget {
  readonly pixelRatio: number;
  readonly shadows: boolean;
  readonly bloom: boolean;
  setPixelRatio(n: number): void;
  setShadows(on: boolean): void;
  setBloom(on: boolean): void;
  /** Scale particle caps (1 = preset). */
  setParticleScale(k: number): void;
}

export const LADDER: readonly QualityStep[] = ['dpr1.5', 'dpr1.25', 'dpr1', 'shadows', 'bloom', 'particles'];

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

  /** Apply the next applicable step. Returns the step taken, or null when exhausted. */
  stepDown(): QualityStep | null {
    const t = this.target;
    while (this.level < LADDER.length) {
      const step = LADDER[this.level++]!;
      let did = false;
      switch (step) {
        case 'dpr1.5': if (t.pixelRatio > 1.5) { t.setPixelRatio(1.5); did = true; } break;
        case 'dpr1.25': if (t.pixelRatio > 1.25) { t.setPixelRatio(1.25); did = true; } break;
        case 'dpr1': if (t.pixelRatio > 1) { t.setPixelRatio(1); did = true; } break;
        case 'shadows': if (t.shadows) { t.setShadows(false); did = true; } break;
        case 'bloom': if (t.bloom) { t.setBloom(false); did = true; } break;
        case 'particles': t.setParticleScale(0.5); did = true; break;
      }
      if (did) {
        this.log.push(step);
        this.grace = 2; // at most one visible pop per 2 s
        return step;
      }
    }
    return null;
  }
}

// Adaptive music: D2 saw drone + war drum at 100 BPM, both driven by intensity (DESIGN §11).
import type { GameState } from '../sim/types';
import type { Engine } from './engine';

const STEP = 60 / 100 / 4; // 16th note at 100 BPM
const LOOKAHEAD = 0.2;

// 16-step drum layers unlocked by intensity; value = relative velocity
const LAYERS: { min: number; steps: Record<number, number> }[] = [
  { min: 0.04, steps: { 0: 1 } },
  { min: 0.15, steps: { 8: 0.85 } },
  { min: 0.35, steps: { 4: 0.6, 12: 0.6 } },
  { min: 0.55, steps: { 10: 0.5, 14: 0.55 } },
  { min: 0.8, steps: { 3: 0.35, 6: 0.4, 11: 0.35, 15: 0.45 } },
];

export class Music {
  private droneFilter: BiquadFilterNode;
  private droneGain: GainNode;
  private drumBus: GainNode;
  private intensity = 0;
  private nextStepT = 0;
  private step = 0;

  constructor(private readonly e: Engine) {
    const ctx = e.ctx;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.droneGain.connect(e.buses.music);
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 300;
    this.droneFilter.Q.value = 1.2;
    this.droneFilter.connect(this.droneGain);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 73.4;
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      o.connect(g);
      g.connect(this.droneFilter);
      o.start();
    }
    // a soft fifth an octave up that fades in with intensity
    const fifth = ctx.createOscillator();
    fifth.type = 'triangle';
    fifth.frequency.value = 110;
    const fg = ctx.createGain();
    fg.gain.value = 0.12;
    fifth.connect(fg);
    fg.connect(this.droneFilter);
    fifth.start();

    this.drumBus = ctx.createGain();
    this.drumBus.gain.value = 0.9;
    this.drumBus.connect(e.buses.music);
    this.nextStepT = ctx.currentTime + 0.1;
  }

  update(dt: number, state: GameState): void {
    const ctx = this.e.ctx;
    const t = ctx.currentTime;
    const active = state.phase === 'playing' || state.phase === 'countdown';
    const target = active ? Math.max(0, Math.min(1, state.enemies.length / 60)) : 0;
    // smooth: rise quickly, fall slowly
    const rate = target > this.intensity ? 1.5 : 0.35;
    this.intensity += (target - this.intensity) * Math.min(1, dt * rate);
    const i = this.intensity;

    this.droneGain.gain.setTargetAtTime(state.phase === 'menu' ? 0.5 : 0.8, t, 1.2);
    this.droneFilter.frequency.setTargetAtTime(300 + 900 * i, t, 0.5);

    // drum scheduler (lookahead)
    if (this.nextStepT < t) this.nextStepT = t + 0.02; // after a stall, don't burst-catch-up
    while (this.nextStepT < t + LOOKAHEAD) {
      if (state.phase === 'playing') {
        let vel = 0;
        for (const l of LAYERS) if (i >= l.min && l.steps[this.step] !== undefined) vel = Math.max(vel, l.steps[this.step]);
        if (vel > 0) this.drum(this.nextStepT, vel * (0.55 + 0.45 * i));
      }
      this.nextStepT += STEP;
      this.step = (this.step + 1) % 16;
    }
  }

  /** War drum hit: sine 60 -> 40 Hz + soft skin noise. Self-cleaning, not counted as a one-shot voice. */
  private drum(at: number, vel: number): void {
    const ctx = this.e.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vel, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    g.connect(this.drumBus);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(60, at);
    o.frequency.exponentialRampToValueAtTime(40, at + 0.3);
    o.connect(g);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, at);
    ng.gain.linearRampToValueAtTime(vel * 0.35, at + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    ng.connect(lp);
    lp.connect(this.drumBus);
    const n = ctx.createBufferSource();
    n.buffer = this.e.brown;
    n.connect(ng);
    o.onended = () => {
      o.disconnect(); g.disconnect(); n.disconnect(); ng.disconnect(); lp.disconnect();
    };
    o.start(at);
    o.stop(at + 0.4);
    n.start(at, Math.random() * 1.5);
    n.stop(at + 0.08);
  }
}

// Adaptive music: D2 saw drone + war drum at 100 BPM, both driven by intensity (DESIGN §11).
// Boss variant (P3-E): while a Sand Colossus walks, a low war-tom march (its footfalls) joins the drums and a minor
// second groans in the drone; it arrives with a brass stinger and falls with a triumphant one.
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

/** Colossus march: 16-step tom pattern (its footfalls) laid over the drums while one is alive. */
const MARCH: Record<number, number> = { 0: 1, 3: 0.55, 6: 0.8, 8: 0.95, 11: 0.55, 14: 0.75 };

export class Music {
  private groanGain: GainNode;
  private colossus = false;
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

    // boss groan: Eb a minor second above the drone, faded in while a colossus is alive
    const groan = ctx.createOscillator();
    groan.type = 'sawtooth';
    groan.frequency.value = 77.8;
    this.groanGain = ctx.createGain();
    this.groanGain.gain.value = 0;
    groan.connect(this.groanGain);
    this.groanGain.connect(this.droneFilter);
    groan.start();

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

    let colossus = false;
    if (active) for (const en of state.enemies) if (en.type === 'colossus' && en.hp > 0) { colossus = true; break; }
    this.colossus = colossus;
    this.groanGain.gain.setTargetAtTime(colossus ? 0.22 : 0, t, colossus ? 1.5 : 0.6);

    this.droneGain.gain.setTargetAtTime(state.phase === 'menu' ? 0.5 : 0.8, t, 1.2);
    this.droneFilter.frequency.setTargetAtTime(300 + 900 * i, t, 0.5);

    // drum scheduler (lookahead)
    if (this.nextStepT < t) this.nextStepT = t + 0.02; // after a stall, don't burst-catch-up
    while (this.nextStepT < t + LOOKAHEAD) {
      if (state.phase === 'playing') {
        let vel = 0;
        for (const l of LAYERS) if (i >= l.min && l.steps[this.step] !== undefined) vel = Math.max(vel, l.steps[this.step]);
        if (vel > 0) this.drum(this.nextStepT, vel * (0.55 + 0.45 * i));
        const m = this.colossus ? MARCH[this.step] : undefined;
        if (m !== undefined) this.drum(this.nextStepT, m * 0.9, 42);
      }
      this.nextStepT += STEP;
      this.step = (this.step + 1) % 16;
    }
  }

  /** Boss stingers (P3-E): `arrive` when a Sand Colossus spawns, `fall` when it dies. */
  stinger(kind: 'arrive' | 'fall'): void {
    const v = this.e.voice({ id: 'stinger', bus: 'music', gain: 0.9, reverb: 0.5 });
    if (!v) return;
    const t = v.t;
    if (kind === 'arrive') { // brass-like stabs falling a tritone, over a sub swell
      const notes = [146.8, 138.6, 103.8];
      notes.forEach((f, i) => {
        const s = t + i * 0.32;
        const lp = v.filter('lowpass', 1400, 1.5, v.env(v.out, 0.5, s, 0.02, i === 2 ? 1.6 : 0.34));
        for (const det of [-9, 0, 9]) v.osc('sawtooth', f, null, s, i === 2 ? 1.62 : 0.36, lp, det);
        v.osc('sawtooth', f / 2, null, s, i === 2 ? 1.62 : 0.36, lp);
      });
      v.osc('sine', 36.7, null, t, 2.4, v.env(v.out, 0.8, t, 0.6, 1.8));
    } else { // triumphant rise into a major chord
      [293.7, 370, 440, 587.3, 740].forEach((f, i) => {
        const s = t + i * 0.1;
        const lp = v.filter('lowpass', 3200, 1, v.env(v.out, 0.35, s, 0.005, 0.45));
        v.osc('sawtooth', f, null, s, 0.47, lp, -5);
        v.osc('sawtooth', f, null, s, 0.47, lp, 5);
      });
      const c = t + 0.5;
      const lp = v.filter('lowpass', 2600, 1, v.env(v.out, 0.5, c, 0.03, 2.6));
      for (const f of [146.8, 220, 293.7, 370, 440]) v.osc('sawtooth', f, null, c, 2.62, lp, (Math.random() - 0.5) * 12);
      v.osc('sine', 73.4, null, c, 2.4, v.env(v.out, 0.8, c, 0.01, 2.4));
    }
  }

  /** War drum hit: sine 60 -> 40 Hz + soft skin noise. Self-cleaning, not counted as a one-shot voice. */
  private drum(at: number, vel: number, f0 = 60): void {
    const ctx = this.e.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vel, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    g.connect(this.drumBus);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f0 * (2 / 3), at + 0.3);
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

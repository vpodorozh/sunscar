// Sand Colossus sounds (PHASE3 §P3-E).
//  plateBreak  a tearing metal shriek into a sub-heavy blast and a ringing, inharmonic armour clang (slabs landing
//              after); the third break adds a rising, detuned roar as the core is laid bare.
//  podLaunch   a hollow mortar thump and a falling whistle, a dull thud on landing.
//  death       the longest sound in the game, timed to fx/kinds/colossus.ts and the collapse: a groaning metal
//              creak under a chain of blasts, the belly slam (sub drop), then the core detonation with a bright
//              ringing tail.
import { COLLAPSE } from '../../render/models/enemies/colossus';
import { COLOSSUS_CYCLE } from '../../sim/data/enemies/colossus';
import type { Engine, Voice } from '../engine';
import type { P } from '../synth';
import type { EnemySfx } from './types';

function clang(v: Voice, t: number, k: number, g: number): void {
  for (const [f, a] of [[141, 0.32], [233, 0.24], [367, 0.18], [529, 0.12], [811, 0.08]] as const) {
    v.osc('square', f * k, f * k * 0.97, t, 1.3, v.filter('lowpass', 2600, 1, v.env(v.out, a * g, t, 0.001, 1.3)));
  }
}

function blast(v: Voice, t: number, k: number, g: number, len = 0.9): void {
  const lp = v.filter('lowpass', 1800, 0.8, v.env(v.out, 0.9 * g, t, 0.003, len));
  lp.frequency.setValueAtTime(1800 * k, t);
  lp.frequency.exponentialRampToValueAtTime(120, t + len);
  v.noise('brown', t, len, v.shaper('soft', lp));
  v.osc('sine', 75 * k, 24, t, len * 0.8, v.env(v.out, 1.0 * g, t, 0.003, len * 0.8));
  v.noise('white', t, 0.012, v.env(v.out, 0.7 * g, t, 0.0005, 0.012));
}

function plateBreak(e: Engine, p: P, plate: number): void {
  const last = plate === COLOSSUS_CYCLE.plates - 1;
  const v = e.voice({ id: 'rumbleHit', bus: 'sfxDry', pan: p.pan, gain: last ? 0.95 : 0.8, reverb: 0.45 });
  if (!v) return;
  const t = v.t;
  // tearing shriek (bolts shearing)
  const sh = v.filter('bandpass', 2400, 3, v.env(v.out, 0.35, t, 0.002, 0.22));
  sh.frequency.setValueAtTime(3200, t);
  sh.frequency.exponentialRampToValueAtTime(900, t + 0.22);
  v.noise('white', t, 0.22, sh);
  v.osc('sawtooth', 1400, 300, t, 0.2, v.filter('lowpass', 3000, 2, v.env(v.out, 0.12, t, 0.002, 0.2)));
  blast(v, t + 0.03, 1, 1, 1.1);
  clang(v, t + 0.03, 1 - plate * 0.06, 1);
  for (let i = 0; i < 3; i++) { // slabs landing
    const s = t + 0.55 + i * 0.16 + Math.random() * 0.06;
    v.noise('brown', s, 0.14, v.filter('lowpass', 420, 0.8, v.env(v.out, 0.55, s, 0.002, 0.14)));
    v.osc('sine', 60, 35, s, 0.14, v.env(v.out, 0.4, s, 0.002, 0.14));
  }
  if (last) { // core exposed: a rising, detuned roar
    const r = t + 0.15;
    const lp = v.filter('lowpass', 500, 2, v.env(v.out, 0.4, r, 0.3, 1.8));
    lp.frequency.setValueAtTime(400, r);
    lp.frequency.exponentialRampToValueAtTime(2200, r + 1.2);
    for (const det of [-18, 0, 16]) v.osc('sawtooth', 55, 82.4, r, 2.0, lp, det);
  }
}

function podLaunch(e: Engine, p: P): void {
  const v = e.voice({ id: 'mortarLaunch', pan: p.pan, gain: 0.7, reverb: 0.3 });
  if (!v) return;
  const t = v.t;
  v.osc('sine', 110, 40, t, 0.3, v.env(v.out, 1, t, 0.003, 0.3));
  v.noise('brown', t, 0.18, v.filter('lowpass', 700, 0.7, v.env(v.out, 0.9, t, 0.002, 0.18)));
  const T = COLOSSUS_CYCLE.podFlight;
  const w = v.filter('bandpass', 1500, 6, v.env(v.out, 0.05, t + 0.1, T * 0.6, T * 0.4));
  v.osc('sine', 1700, 650, t + 0.1, T - 0.1, w);
  const l = t + T;
  v.noise('brown', l, 0.3, v.filter('lowpass', 600, 0.8, v.env(v.out, 0.8, l, 0.003, 0.3)));
  v.osc('sine', 80, 30, l, 0.3, v.env(v.out, 0.8, l, 0.003, 0.3));
}

function death(e: Engine, p: P): void {
  const v = e.voice({ id: 'deathGiant', bus: 'sfxDry', pan: p.pan * 0.5, gain: 1, reverb: 0.6 });
  if (!v) return;
  const t = v.t;
  // the first hit: core rupture
  blast(v, t, 1.1, 1, 1.2);
  clang(v, t, 0.8, 0.8);
  // groaning metal creak under everything (collapse)
  const cr = v.filter('bandpass', 180, 6, v.env(v.out, 0.5, t + 0.2, 0.6, COLLAPSE.fall));
  const cro = v.osc('sawtooth', 62, 38, t + 0.2, COLLAPSE.fall, cr);
  v.osc('sine', 5.5, null, t + 0.2, COLLAPSE.fall, v.gain(cro.frequency, 9)); // wobble
  // chain of blasts across the hull
  for (let i = 0; i < 12; i++) {
    const s = t + 0.1 + i * 0.13;
    const lp = v.filter('lowpass', 1300, 0.8, v.env(v.out, 0.45, s, 0.003, 0.45));
    v.noise('brown', s, 0.45, lp, 0.85 + Math.random() * 0.35);
    v.osc('sine', 85 - i * 3, 30, s, 0.3, v.env(v.out, 0.5, s, 0.002, 0.3));
  }
  // belly slam
  const sl = t + COLLAPSE.fall;
  blast(v, sl, 0.7, 1.1, 1.6);
  v.osc('sine', 40, 16, sl, 1.6, v.env(v.out, 1.1, sl, 0.004, 1.6));
  // core detonation: long roar and a bright ring
  const f = sl + 0.45;
  const lp = v.filter('lowpass', 2600, 0.9, v.env(v.out, 1, f, 0.005, 3.6));
  lp.frequency.setValueAtTime(2600, f);
  lp.frequency.exponentialRampToValueAtTime(70, f + 3.6);
  v.noise('brown', f, 3.6, v.shaper('soft', lp));
  v.osc('sine', 52, 15, f, 3.2, v.env(v.out, 1.1, f, 0.01, 3.2));
  v.noise('white', f, 0.03, v.env(v.out, 0.9, f, 0.0005, 0.03));
  for (const [fr, a] of [[587.3, 0.07], [880, 0.05], [1174.7, 0.035]] as const) {
    v.osc('sine', fr, fr * 0.99, f + 0.05, 3.0, v.env(v.out, a, f + 0.05, 0.02, 3.0));
  }
}

export const COLOSSUS_SFX: EnemySfx = {
  death(e, p) { death(e, p); },
  onEvent(e, p, ev) {
    if (ev.t === 'plateBreak') plateBreak(e, p, ev.plate);
    else if (ev.t === 'podLaunch') podLaunch(e, p);
  },
};

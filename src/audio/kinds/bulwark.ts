// Bulwark sounds (PHASE3 §P3-C). wallHit: a low, humming energy thunk (capped by the shieldHit voice limits); the
// wall breaking is a big glassy shatter over a sub drop. Death: heavy blast + a ringing armour clang + falling slabs.
import type { Engine } from '../engine';
import type { P } from '../synth';
import type { EnemySfx } from './types';

function wallShatter(e: Engine, p: P): void {
  const v = e.voice({ id: 'shieldBreak', pan: p.pan, gain: 0.45 * (p.gain ?? 1), reverb: 0.45 });
  if (!v) return;
  const t = v.t;
  for (let i = 0; i < 8; i++) {
    const f = (1400 + Math.random() * 3600) * p.pitch;
    const s = t + Math.random() * 0.05;
    v.osc('sine', f, f * 0.96, s, 0.5, v.env(v.out, 0.16, s, 0.001, 0.5));
  }
  v.noise('white', t, 0.14, v.filter('highpass', 2000, 0.7, v.env(v.out, 0.8, t, 0.001, 0.14)));
  v.osc('sine', 110, 38, t, 0.45, v.env(v.out, 0.9, t, 0.002, 0.45));
}

export const BULWARK_SFX: EnemySfx = {
  death(e, p) {
    const v = e.voice({ id: 'deathHeavy', pan: p.pan, gain: 0.7 * (p.gain ?? 1), reverb: 0.35 });
    if (!v) return;
    const t = v.t + 0.2; // lines up with the armour shatter after the stagger (fx/kinds/bulwark.ts)
    const k = p.pitch;
    v.noise('brown', t, 0.8, v.shaper('soft', v.filter('lowpass', 1300, 0.8, v.env(v.out, 1, t, 0.003, 0.8))));
    v.osc('sine', 70 * k, 26, t, 0.7, v.env(v.out, 1, t, 0.003, 0.7));
    // armour clang: inharmonic partials ringing out
    for (const [f, g] of [[182, 0.3], [271, 0.22], [437, 0.16], [611, 0.1]] as const) {
      v.osc('square', f * k, f * k * 0.98, t, 0.7, v.filter('lowpass', 2400, 1, v.env(v.out, g, t, 0.001, 0.7)));
    }
    for (let i = 0; i < 3; i++) { // slabs landing
      const s = t + 0.35 + i * 0.12 + Math.random() * 0.05;
      v.noise('brown', s, 0.1, v.filter('lowpass', 500, 0.8, v.env(v.out, 0.5, s, 0.002, 0.1)));
    }
  },

  onEvent(e, p, ev) {
    if (ev.t !== 'wallHit') return;
    if (ev.wallHp <= 0) { wallShatter(e, p); return; }
    const v = e.voice({ id: 'shieldHit', pan: p.pan, gain: 0.11 * (p.gain ?? 1), reverb: 0.12 });
    if (!v) return;
    const t = v.t;
    const o = v.osc('sine', 330 * p.pitch, 300 * p.pitch, t, 0.12, v.env(v.out, 1, t, 0.002, 0.12));
    v.osc('sine', 47, null, t, 0.12, v.gain(o.frequency, 90));
    v.osc('triangle', 95, 60, t, 0.1, v.env(v.out, 0.6, t, 0.002, 0.1));
  },
};

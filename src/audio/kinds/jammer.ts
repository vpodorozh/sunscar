// Jammer sounds (PHASE3 §P3-C). Death: the field collapses — a stuttering square-wave glitch diving in pitch over a
// burst of radio static, then a short electrical thump.
import type { EnemySfx } from './types';

export const JAMMER_SFX: EnemySfx = {
  death(e, p) {
    const v = e.voice({ id: 'stun', pan: p.pan, gain: 0.3 * (p.gain ?? 1), reverb: 0.22 });
    if (!v) return;
    const t = v.t, k = p.pitch;
    // stutter: a square LFO chops the glitch tone
    const chop = v.env(v.out, 0.55, t, 0.002, 0.34);
    const am = v.gain(chop.gain, 0.5);
    v.osc('square', 32, 18, t, 0.34, am);
    const o = v.osc('square', 1500 * k, 110 * k, t, 0.34, v.filter('bandpass', 1800, 1.5, chop));
    v.osc('sine', 60, 20, t, 0.34, v.gain(o.frequency, 240)); // FM warble
    v.noise('white', t, 0.24, v.filter('highpass', 3500, 0.7, v.env(v.out, 0.35, t, 0.003, 0.24)));
    const s = t + 0.2;
    v.osc('sine', 130 * k, 40, s, 0.2, v.env(v.out, 0.9, s, 0.002, 0.2));
    v.noise('brown', s, 0.15, v.filter('lowpass', 900, 0.7, v.env(v.out, 0.6, s, 0.002, 0.15)));
  },
};

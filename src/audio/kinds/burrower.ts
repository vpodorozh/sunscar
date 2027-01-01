// Burrower sounds (PHASE3 §P3-C). Surface: a rising subterranean rumble that breaks into a gravelly crunch. Death: a
// rocky boom with the drill's whine spinning down.
import type { EnemySfx } from './types';

export const BURROWER_SFX: EnemySfx = {
  death(e, p) {
    const v = e.voice({ id: 'deathHeavy', pan: p.pan, gain: 0.55 * (p.gain ?? 1), reverb: 0.28 });
    if (!v) return;
    const t = v.t, k = p.pitch;
    v.noise('brown', t, 0.5, v.filter('lowpass', 1100, 0.8, v.env(v.out, 1, t, 0.002, 0.5)));
    v.osc('sine', 95 * k, 35, t, 0.4, v.env(v.out, 0.9, t, 0.002, 0.4));
    v.noise('white', t, 0.12, v.filter('bandpass', 700, 1.0, v.env(v.out, 0.5, t, 0.001, 0.12)));
    v.osc('sawtooth', 900 * k, 160 * k, t + 0.03, 0.6, v.filter('bandpass', 1200, 3, v.env(v.out, 0.22, t + 0.03, 0.01, 0.6)));
  },

  onEvent(e, p, ev) {
    if (ev.t !== 'surface') return;
    const v = e.voice({ id: 'burrow', pan: p.pan, gain: 0.55, reverb: 0.25 });
    if (!v) return;
    const t = v.t;
    const lp = v.filter('lowpass', 180, 0.9, v.env(v.out, 1, t, 0.12, 0.55));
    lp.frequency.setValueAtTime(180, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.2);
    v.noise('brown', t, 0.7, lp);
    v.osc('sine', 62, 34, t, 0.6, v.env(v.out, 0.7, t, 0.05, 0.55));
    for (let i = 0; i < 5; i++) { // gravel
      const s = t + 0.14 + i * 0.05 + Math.random() * 0.03;
      v.noise('white', s, 0.04, v.filter('bandpass', 500 + Math.random() * 900, 1.6, v.env(v.out, 0.35, s, 0.001, 0.04)));
    }
  },
};

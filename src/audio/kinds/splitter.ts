// Splitter sounds (PHASE3 §P3-C). Death: a wet, fleshy crack. Split: four quick rising pops as the brood tears free.
import type { EnemySfx } from './types';

export const SPLITTER_SFX: EnemySfx = {
  death(e, p) {
    const v = e.voice({ id: 'deathSmall', pan: p.pan, gain: 0.32 * (p.gain ?? 1), reverb: 0.14 });
    if (!v) return;
    const t = v.t, k = p.pitch;
    v.noise('white', t, 0.07, v.filter('bandpass', 900 * k, 1.4, v.env(v.out, 0.9, t, 0.001, 0.07)));
    const sq = v.filter('lowpass', 1400, 4, v.env(v.out, 0.45, t + 0.01, 0.004, 0.16)); // squelch: resonant sweep down
    sq.frequency.setValueAtTime(1400 * k, t);
    sq.frequency.exponentialRampToValueAtTime(220, t + 0.16);
    v.osc('sawtooth', 140 * k, 60 * k, t + 0.01, 0.16, sq);
    v.osc('sine', 220 * k, 70, t, 0.1, v.env(v.out, 0.8, t, 0.001, 0.1));
  },

  onEvent(e, p, ev) {
    if (ev.t !== 'split') return;
    const v = e.voice({ id: 'bomblet', pan: p.pan, gain: 0.26 * (p.gain ?? 1), reverb: 0.12 });
    if (!v) return;
    for (let i = 0; i < ev.n; i++) {
      const s = v.t + 0.03 + i * 0.045;
      const f = (520 + i * 110) * p.pitch;
      v.osc('square', f, f * 0.45, s, 0.05, v.filter('lowpass', 2600, 0.8, v.env(v.out, 0.5, s, 0.001, 0.05)));
      v.noise('white', s, 0.025, v.filter('bandpass', 2000 + i * 300, 1.2, v.env(v.out, 0.5, s, 0.0005, 0.025)));
    }
  },
};

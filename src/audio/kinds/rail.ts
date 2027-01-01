// Rail Driver sounds (PHASE3 §P3-B), local recipes on the Engine voice API (voice id 'lance': same weight class).
// Shot = a 90 ms capacitor whine → a supersonic crack (high-passed white noise) + a falling "zzhT" saw pair through a
// sweeping low-pass + a chest-thump sub + a long metallic ring-out. Skewer is deeper and longer; Shockline adds a
// plasma crackle. More bodies pierced → a heavier thump.
import type { Engine } from '../engine';
import type { P } from '../synth';
import type { ProjectileSfx, TurretSfx } from './types';

function railShot(e: Engine, p: P, branch: 'A' | 'B' | null, pierced: number): void {
  const heavy = branch === 'A';
  const v = e.voice({ id: 'lance', bus: 'sfxDry', pan: p.pan, gain: (heavy ? 0.62 : 0.5) * (p.gain ?? 1), reverb: 0.35 });
  if (!v) return;
  const t = v.t;
  const k = p.pitch * (heavy ? 0.8 : 1);
  // capacitor whine
  v.osc('sine', 900 * k, 5200 * k, t, 0.09, v.env(v.out, 0.18, t, 0.07, 0.02));
  const f = t + 0.09;
  // crack
  v.noise('white', f, 0.03, v.filter('highpass', 3500, 0.8, v.env(v.out, 1.0, f, 0.0004, 0.03)));
  // falling saw pair through a sweeping low-pass
  const dec = heavy ? 0.55 : 0.38;
  const lp = v.filter('lowpass', 7000, 2.2, v.env(v.out, 0.55, f, 0.001, dec));
  lp.frequency.setValueAtTime(7000, f);
  lp.frequency.exponentialRampToValueAtTime(300, f + dec);
  v.osc('sawtooth', 440 * k, 60 * k, f, dec, lp, -9);
  v.osc('sawtooth', 446 * k, 58 * k, f, dec, lp, 9);
  // chest thump, heavier with more pierced
  const thump = Math.min(1.2, 0.75 + pierced * 0.08);
  v.osc('sine', 75 * k, 28, f, 0.35, v.shaper('soft', v.env(v.out, thump, f, 0.002, 0.35)));
  // metallic ring-out
  v.osc('triangle', 1870 * k, 1810 * k, f, heavy ? 1.1 : 0.8, v.env(v.out, 0.08, f, 0.002, heavy ? 1.1 : 0.8));
  v.osc('sine', 2790 * k, 2760 * k, f, 0.6, v.env(v.out, 0.05, f, 0.002, 0.6));
  if (branch === 'B') {
    // plasma crackle: band-passed brown noise with a fast flutter
    const bp = v.filter('bandpass', 1400, 2.5, v.env(v.out, 0.35, f + 0.02, 0.01, 0.5));
    const flutter = v.gain(bp.frequency, 700);
    v.osc('square', 23, null, f, 0.55, flutter);
    v.noise('brown', f, 0.55, bp, 1.3);
  }
}

export const RAIL_SFX: TurretSfx = {
  fire: (e, p, ev) => railShot(e, p, ev.branch, ev.targetIds.length),
};

/** The strip burns out silently (its ignition is part of the Shockline shot). */
export const RAIL_STRIP_SFX: ProjectileSfx = {};

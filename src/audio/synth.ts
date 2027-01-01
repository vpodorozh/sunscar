// One function per recipe in DESIGN §11. Every sound is layered click / body / tail.
import type { Engine, Voice } from './engine';

export interface P {
  pan: number;
  /** pitch multiplier (jitter, combo, overcharge) */
  pitch: number;
  /** extra gain multiplier */
  gain?: number;
}

const semi = (n: number) => Math.pow(2, n / 12);

// ---------------------------------------------------------------- weapons

export function pulseShot(e: Engine, p: P): void {
  const v = e.voice({ id: 'pulse', pan: p.pan, gain: 0.25 * (p.gain ?? 1), reverb: 0.08 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  v.osc('square', 880 * k, 220 * k, t, 0.06, v.filter('lowpass', 4500, 0.7, v.env(v.out, 0.7, t, 0.001, 0.06)));
  v.noise('white', t, 0.03, v.filter('bandpass', 2500 * k, 1.2, v.env(v.out, 0.9, t, 0.001, 0.03)));
  v.osc('sine', 150 * k, 70 * k, t, 0.05, v.env(v.out, 0.8, t, 0.001, 0.05));
}

export function gatlingShot(e: Engine, p: P): void {
  const v = e.voice({ id: 'gatling', pan: p.pan, gain: 0.2 * (p.gain ?? 1), reverb: 0.05 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  const lp = v.filter('lowpass', 3000, 0.7, v.out);
  v.osc('square', 880 * k, 220 * k, t, 0.05, v.env(lp, 0.6, t, 0.001, 0.05));
  v.noise('white', t, 0.03, v.filter('bandpass', 2500 * k, 1.0, v.env(lp, 0.8, t, 0.001, 0.03)));
  v.osc('sine', 90 * k, 60 * k, t, 0.04, v.env(v.out, 1.0, t, 0.001, 0.04));
}

export function sabotShot(e: Engine, p: P): void {
  const v = e.voice({ id: 'sabot', pan: p.pan, gain: 0.5 * (p.gain ?? 1), reverb: 0.2 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  v.noise('white', t, 0.02, v.filter('highpass', 3000, 0.7, v.env(v.out, 0.9, t, 0.0005, 0.02)));
  v.osc('sine', 160 * k, 50 * k, t, 0.18, v.env(v.out, 1.0, t, 0.002, 0.18));
  v.osc('triangle', 1200 * k, 500 * k, t, 0.08, v.env(v.out, 0.15, t, 0.001, 0.08));
}

export function mortarLaunch(e: Engine, p: P): void {
  const v = e.voice({ id: 'mortarLaunch', pan: p.pan, gain: 0.55 * (p.gain ?? 1), reverb: 0.15 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  v.osc('sine', 140 * k, 60 * k, t, 0.2, v.env(v.out, 1.0, t, 0.003, 0.2));
  v.noise('brown', t, 0.08, v.filter('lowpass', 900, 0.7, v.env(v.out, 0.9, t, 0.001, 0.08)));
}

export function mortarWhistle(e: Engine, p: P, flight: number): void {
  const v = e.voice({ id: 'whistle', pan: p.pan, gain: 0.05 * (p.gain ?? 1), reverb: 0.1 });
  if (!v) return;
  const t = v.t + 0.08, k = p.pitch;
  const dur = Math.max(0.15, flight - 0.1);
  const g = v.track(v.ctx.createGain());
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(1, t + dur * 0.3);
  g.gain.setValueAtTime(1, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(v.out);
  v.osc('sine', 1400 * k, 700 * k, t, dur, g);
}

export function arcZap(e: Engine, p: P): void {
  const v = e.voice({ id: 'arc', pan: p.pan, gain: 0.16 * (p.gain ?? 1), reverb: 0.15 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  const lp = v.filter('lowpass', 5000, 0.7, v.env(v.out, 1, t, 0.002, 0.11));
  const car = v.osc('sawtooth', 1200 * k, null, t, 0.11, lp);
  const fmGain = v.gain(car.frequency, 800);
  v.osc('square', 60, null, t, 0.11, fmGain);
  v.noise('white', t, 0.09, v.filter('highpass', 4000, 0.7, v.env(v.out, 0.5, t, 0.001, 0.09)), 0.7);
}

export function lanceShot(e: Engine, p: P, big: boolean): void {
  const v = e.voice({ id: 'lance', pan: p.pan, gain: (big ? 0.6 : 0.45) * (p.gain ?? 1), reverb: 0.3 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  // charge
  v.osc('sine', 300 * k, 2400 * k, t, 0.12, v.env(v.out, 0.25, t, 0.1, 0.03));
  // fire
  const f = t + 0.12;
  const dec = big ? 0.6 : 0.35;
  const lp = v.filter('lowpass', 400, 1.5, v.env(v.out, 0.6, f, 0.003, dec));
  lp.frequency.setValueAtTime(400, f);
  lp.frequency.exponentialRampToValueAtTime(6000, f + 0.05);
  lp.frequency.exponentialRampToValueAtTime(600, f + dec);
  const base = (big ? 82 : 110) * k;
  v.osc('sawtooth', base, base * 0.9, f, dec, lp, -12);
  v.osc('sawtooth', base, base * 0.9, f, dec, lp, 12);
  v.osc('sine', 50, 30, f, big ? 0.4 : 0.25, v.env(v.out, 1.0, f, 0.002, big ? 0.4 : 0.25));
  v.noise('white', f, 0.02, v.filter('highpass', 2500, 0.7, v.env(v.out, 0.5, f, 0.0005, 0.02)));
}

/** Prism (Lance branch B) fires 5/s: a lighter short beam zap. */
export function prismZap(e: Engine, p: P): void {
  const v = e.voice({ id: 'prism', pan: p.pan, gain: 0.14 * (p.gain ?? 1), reverb: 0.1 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  const lp = v.filter('lowpass', 3500, 2, v.env(v.out, 0.7, t, 0.002, 0.09));
  v.osc('sawtooth', 440 * k, 330 * k, t, 0.09, lp, -8);
  v.osc('sawtooth', 440 * k, 330 * k, t, 0.09, lp, 8);
  v.osc('sine', 1800 * k, 900 * k, t, 0.05, v.env(v.out, 0.3, t, 0.001, 0.05));
}

export function flakPop(e: Engine, p: P): void {
  const v = e.voice({ id: 'flakPop', pan: p.pan, gain: 0.3 * (p.gain ?? 1), reverb: 0.05 });
  if (!v) return;
  const t = v.t;
  v.noise('white', t, 0.025, v.filter('bandpass', 900 * p.pitch, 1.5, v.env(v.out, 1, t, 0.001, 0.025)));
  v.osc('sine', 200 * p.pitch, 90, t, 0.04, v.env(v.out, 0.5, t, 0.001, 0.04));
}

export function flakBurst(e: Engine, p: P): void {
  const v = e.voice({ id: 'flakBurst', pan: p.pan, gain: 0.35 * (p.gain ?? 1), reverb: 0.2 });
  if (!v) return;
  const t = v.t;
  v.noise('white', t, 0.06, v.filter('lowpass', 1200 * p.pitch, 0.8, v.env(v.out, 1, t, 0.001, 0.06)));
  v.noise('white', t, 0.008, v.env(v.out, 0.4, t, 0.0005, 0.008));
  v.osc('sine', 120 * p.pitch, 50, t, 0.08, v.env(v.out, 0.6, t, 0.001, 0.08));
}

export function missileLaunch(e: Engine, p: P): void {
  const v = e.voice({ id: 'missile', pan: p.pan, gain: 0.3 * (p.gain ?? 1), reverb: 0.2 });
  if (!v) return;
  const t = v.t;
  const bp = v.filter('bandpass', 600, 1.2, v.env(v.out, 1, t, 0.03, 0.35));
  bp.frequency.setValueAtTime(600 * p.pitch, t);
  bp.frequency.exponentialRampToValueAtTime(3000 * p.pitch, t + 0.35);
  v.noise('white', t, 0.38, bp);
  v.osc('sine', 110 * p.pitch, 60, t, 0.12, v.env(v.out, 0.7, t, 0.002, 0.12));
}

/** Cryo Lock pulse: cold glassy burst. */
export function cryoPulse(e: Engine, p: P): void {
  const v = e.voice({ id: 'cryo', pan: p.pan, gain: 0.22 * (p.gain ?? 1), reverb: 0.45 });
  if (!v) return;
  const t = v.t;
  const freqs = [1760, 2637, 3520, 4186];
  for (let i = 0; i < freqs.length; i++) {
    v.osc('sine', freqs[i] * p.pitch, freqs[i] * p.pitch * 0.97, t, 0.7, v.env(v.out, 0.25, t + i * 0.012, 0.002, 0.7 - i * 0.1));
  }
  const bp = v.filter('bandpass', 5000, 1, v.env(v.out, 0.5, t, 0.01, 0.35));
  bp.frequency.setValueAtTime(6000, t);
  bp.frequency.exponentialRampToValueAtTime(1500, t + 0.35);
  v.noise('white', t, 0.36, bp);
  v.osc('sine', 220, 110, t, 0.25, v.env(v.out, 0.5, t, 0.005, 0.25));
}

// ---------------------------------------------------------------- explosions

function explosionBody(v: Voice, t: number, k: number, big: boolean, scale: number): void {
  const len = big ? 1.4 : 0.7;
  const lp = v.filter('lowpass', 1800, 0.9, v.env(v.out, 0.9 * scale, t, 0.004, len));
  lp.frequency.setValueAtTime(1800 * k, t);
  lp.frequency.exponentialRampToValueAtTime(120, t + len);
  const src = big ? v.shaper('soft', lp) : lp;
  v.noise('brown', t, len, src, 0.9 + 0.2 * k);
  v.osc('sine', 90 * k, 35, t, 0.4, v.env(v.out, 1.0 * scale, t, 0.002, 0.4));
  if (big) v.osc('sine', 55 * k, 25, t, 0.9, v.env(v.out, 1.0 * scale, t, 0.004, 0.9));
  v.noise('white', t, 0.008, v.env(v.out, 0.7 * scale, t, 0.0005, 0.008));
}

export function explosionMed(e: Engine, p: P): void {
  const v = e.voice({ id: 'explMed', pan: p.pan, gain: 0.55 * (p.gain ?? 1), reverb: 0.3 });
  if (!v) return;
  explosionBody(v, v.t, p.pitch, false, 1);
}

export function bomblet(e: Engine, p: P): void {
  const v = e.voice({ id: 'bomblet', pan: p.pan, gain: 0.3 * (p.gain ?? 1), reverb: 0.2 });
  if (!v) return;
  const t = v.t, k = p.pitch * 1.25;
  const lp = v.filter('lowpass', 1600, 0.8, v.env(v.out, 0.9, t, 0.003, 0.35));
  lp.frequency.setValueAtTime(1600 * k, t);
  lp.frequency.exponentialRampToValueAtTime(150, t + 0.35);
  v.noise('brown', t, 0.35, lp);
  v.osc('sine', 110 * k, 45, t, 0.2, v.env(v.out, 0.8, t, 0.002, 0.2));
  v.noise('white', t, 0.006, v.env(v.out, 0.5, t, 0.0005, 0.006));
}

export function explosionBig(e: Engine, p: P): void {
  const v = e.voice({ id: 'explBig', pan: p.pan, gain: 0.7 * (p.gain ?? 1), reverb: 0.3 });
  if (!v) return;
  explosionBody(v, v.t, p.pitch, true, 1);
}

export function cannonFire(e: Engine, p: P): void {
  const v = e.voice({ id: 'cannon', bus: 'sfxDry', pan: p.pan, gain: 0.75 * (p.gain ?? 1), reverb: 0.3 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  // crack
  v.noise('white', t, 0.015, v.filter('highpass', 1500, 0.7, v.env(v.out, 1, t, 0.0005, 0.015)));
  // body
  explosionBody(v, t, k, false, 1);
  // chest punch
  v.osc('sine', 70 * k, 32, t, 0.3, v.shaper('soft', v.env(v.out, 0.9, t, 0.002, 0.3)));
  // metallic ring
  const ring = v.env(v.out, 0.12, t + 0.005, 0.002, 0.5);
  for (const f of [410, 620, 930]) v.osc('sine', f * k, f * k * 0.99, t, 0.52, ring);
}

export function orbitalRiser(e: Engine, p: P, dur: number): void {
  const v = e.voice({ id: 'orbitalRiser', bus: 'sfxDry', pan: p.pan, gain: 0.35, reverb: 0.3 });
  if (!v) return;
  const t = v.t;
  const d = Math.max(0.15, dur);
  const g = v.track(v.ctx.createGain());
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + d);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.08);
  g.connect(v.out);
  const lp = v.filter('lowpass', 800, 3, g);
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.exponentialRampToValueAtTime(6000, t + d);
  v.osc('sawtooth', 200, 1600, t, d + 0.08, lp, -7);
  v.osc('sawtooth', 200, 1600, t, d + 0.08, lp, 7);
  const bp = v.filter('bandpass', 500, 0.8, g);
  bp.frequency.setValueAtTime(500, t);
  bp.frequency.exponentialRampToValueAtTime(5000, t + d);
  v.noise('white', t, d + 0.08, v.gain(bp, 0.8));
}

export function orbitalImpact(e: Engine, p: P): void {
  const v = e.voice({ id: 'orbitalImpact', bus: 'sfxDry', pan: p.pan, gain: 0.7 * 1.5, reverb: 0.5 });
  if (!v) return;
  const t = v.t;
  explosionBody(v, t, p.pitch, true, 1);
  v.osc('sine', 30, 24, t, 1.5, v.env(v.out, 1.0, t, 0.01, 1.5));
  v.noise('white', t, 0.03, v.filter('highpass', 2000, 0.7, v.env(v.out, 0.8, t, 0.0005, 0.03)));
  e.duckSfx(t, -8, 0.4);
}

// ---------------------------------------------------------------- hits

export function hitTick(e: Engine, p: P, armored: boolean): void {
  const v = e.voice({ id: 'hit', pan: p.pan, gain: 0.1 * (p.gain ?? 1), reverb: 0 });
  if (v) v.osc('triangle', 1800 * p.pitch, 1500 * p.pitch, v.t, 0.015, v.env(v.out, 1, v.t, 0.0005, 0.015));
  if (!armored) return;
  const c = e.voice({ id: 'clank', pan: p.pan, gain: 0.12 * (p.gain ?? 1), reverb: 0.05 });
  if (!c) return;
  const lp = c.filter('lowpass', 2200, 1, c.env(c.out, 1, c.t, 0.001, 0.04));
  c.osc('square', 320 * p.pitch, 280 * p.pitch, c.t, 0.04, lp);
}

export function shieldHit(e: Engine, p: P): void {
  const v = e.voice({ id: 'shieldHit', pan: p.pan, gain: 0.12 * (p.gain ?? 1), reverb: 0.1 });
  if (!v) return;
  const o = v.osc('sine', 1200 * p.pitch, null, v.t, 0.09, v.env(v.out, 1, v.t, 0.002, 0.09));
  v.osc('sine', 30, null, v.t, 0.09, v.gain(o.frequency, 60));
}

export function shieldBreak(e: Engine, p: P): void {
  const v = e.voice({ id: 'shieldBreak', pan: p.pan, gain: 0.3 * (p.gain ?? 1), reverb: 0.35 });
  if (!v) return;
  const t = v.t;
  for (let i = 0; i < 5; i++) {
    const f = (2000 + Math.random() * 3000) * p.pitch;
    v.osc('sine', f, f * 0.98, t, 0.4, v.env(v.out, 0.22, t + Math.random() * 0.02, 0.001, 0.4));
  }
  v.noise('white', t, 0.08, v.filter('highpass', 2500, 0.7, v.env(v.out, 0.7, t, 0.001, 0.08)));
  v.osc('sine', 300 * p.pitch, 120, t, 0.1, v.env(v.out, 0.4, t, 0.001, 0.1));
}

// ---------------------------------------------------------------- deaths

export function deathSmall(e: Engine, p: P): void {
  const v = e.voice({ id: 'deathSmall', pan: p.pan, gain: 0.28 * (p.gain ?? 1), reverb: 0.12 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  v.noise('white', t, 0.05, v.filter('bandpass', 1800 * k, 0.9, v.env(v.out, 0.8, t, 0.001, 0.05)));
  v.osc('square', 300 * k, 80 * k, t, 0.09, v.filter('lowpass', 2500, 0.7, v.env(v.out, 0.5, t, 0.001, 0.09)));
  v.osc('sine', 160 * k, 60, t, 0.08, v.env(v.out, 0.8, t, 0.001, 0.08));
}

export function deathHeavy(e: Engine, p: P): void {
  const v = e.voice({ id: 'deathHeavy', pan: p.pan, gain: 0.65 * (p.gain ?? 1), reverb: 0.3 });
  if (!v) return;
  const t = v.t;
  explosionBody(v, t, p.pitch, true, 1);
  v.osc('sawtooth', 220 * p.pitch, 40, t + 0.05, 0.8, v.filter('lowpass', 800, 1.5, v.env(v.out, 0.35, t + 0.05, 0.02, 0.8)));
}

export function deathGiant(e: Engine, p: P): void {
  const v = e.voice({ id: 'deathGiant', bus: 'sfxDry', pan: p.pan, gain: 0.9 * (p.gain ?? 1), reverb: 0.55 });
  if (!v) return;
  const t = v.t;
  // chain of detonations head to tail, then a finale
  for (let i = 0; i < 6; i++) {
    const s = t + i * 0.18;
    const lp = v.filter('lowpass', 1400, 0.8, v.env(v.out, 0.5, s, 0.003, 0.5));
    v.noise('brown', s, 0.5, lp, 0.9 + Math.random() * 0.3);
    v.osc('sine', 80 - i * 4, 30, s, 0.35, v.env(v.out, 0.6, s, 0.002, 0.35));
  }
  const f = t + 1.1;
  const lp = v.filter('lowpass', 2000, 0.9, v.env(v.out, 1, f, 0.005, 2.6));
  lp.frequency.setValueAtTime(2000, f);
  lp.frequency.exponentialRampToValueAtTime(80, f + 2.6);
  v.noise('brown', f, 2.6, v.shaper('soft', lp));
  v.osc('sine', 48, 18, f, 2.4, v.env(v.out, 1, f, 0.01, 2.4));
  v.osc('sawtooth', 110, 27, t, 2.2, v.filter('lowpass', 600, 2, v.env(v.out, 0.35, t, 0.2, 2.0)));
  v.noise('white', f, 0.02, v.env(v.out, 0.8, f, 0.0005, 0.02));
}

export function overkill(e: Engine, p: P): void {
  const v = e.voice({ id: 'overkill', pan: p.pan, gain: 0.5 * (p.gain ?? 1), reverb: 0.15 });
  if (!v) return;
  const t = v.t;
  v.osc('sine', 60 * p.pitch, 45, t, 0.25, v.env(v.out, 1, t, 0.002, 0.25));
  v.noise('white', t, 0.012, v.filter('lowpass', 1200, 0.7, v.env(v.out, 0.6, t, 0.0005, 0.012)), 0.5);
}

// ---------------------------------------------------------------- boss

export function leviathanRoar(e: Engine, p: P): void {
  const v = e.voice({ id: 'roar', bus: 'sfxDry', pan: p.pan, gain: 0.45, reverb: 0.45 });
  if (!v) return;
  const t = v.t, d = 1.8;
  const env = v.env(v.out, 1, t, 0.15, d);
  const shaper = v.shaper('hard', v.gain(env, 0.6));
  const mix = v.gain(shaper, 0.8);
  const f1 = v.filter('bandpass', 300, 4, mix);
  const f2 = v.filter('bandpass', 700, 5, mix);
  const low = v.filter('lowpass', 200, 0.7, mix);
  for (const det of [-14, 0, 13]) {
    const o = v.osc('sawtooth', 55, null, t, d, f1, det);
    o.frequency.exponentialRampToValueAtTime(55 * semi(-5), t + 1.6);
    o.connect(f2);
    o.connect(low);
  }
  v.noise('brown', t, d, v.filter('bandpass', 400, 1, v.env(v.out, 0.5, t, 0.2, d)));
}

export function rumbleHit(e: Engine, p: P): void {
  const v = e.voice({ id: 'rumbleHit', bus: 'sfxDry', pan: p.pan, gain: 0.8, reverb: 0.35 });
  if (!v) return;
  explosionBody(v, v.t, 0.8, true, 1);
  v.osc('sine', 36, 22, v.t, 1.2, v.env(v.out, 1, v.t, 0.02, 1.2));
}

export function burrowRumble(e: Engine, p: P): void {
  const v = e.voice({ id: 'burrow', pan: p.pan, gain: 0.45, reverb: 0.2 });
  if (!v) return;
  const t = v.t;
  v.noise('brown', t, 1.3, v.filter('lowpass', 220, 0.8, v.env(v.out, 1, t, 0.15, 1.1)));
  v.osc('sine', 45, 28, t, 1.0, v.env(v.out, 0.6, t, 0.08, 0.9));
}

// ---------------------------------------------------------------- alerts & music-ish

export function coreAlarm(e: Engine): void {
  const v = e.voice({ id: 'alarm', bus: 'sfxDry', gain: 0.22, reverb: 0.15 });
  if (!v) return;
  const t = v.t;
  const lp = v.filter('lowpass', 2500, 0.7, v.out);
  v.osc('square', 440, null, t, 0.12, v.env(lp, 1, t, 0.003, 0.12));
  v.osc('square', 330, null, t + 0.12, 0.12, v.env(lp, 1, t + 0.12, 0.003, 0.12));
  v.osc('sine', 90, 40, t, 0.25, v.env(v.out, 1.4, t, 0.002, 0.25));
}

export function waveHorn(e: Engine, boss: boolean): void {
  const v = e.voice({ id: 'horn', bus: 'sfxDry', gain: 0.35, reverb: 0.4 });
  if (!v) return;
  const t = v.t;
  const d = boss ? 2.5 : 1.8;
  const f = boss ? 36.7 : 73.4;
  const g = v.track(v.ctx.createGain());
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + d * 0.35);
  g.gain.setValueAtTime(1, t + d * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  g.connect(v.out);
  const lp = v.filter('lowpass', 400, 2, g);
  lp.frequency.setValueAtTime(400, t);
  lp.frequency.exponentialRampToValueAtTime(1200, t + d * 0.5);
  lp.frequency.exponentialRampToValueAtTime(500, t + d);
  v.osc('sawtooth', f, null, t, d, lp, -8);
  v.osc('sawtooth', f, null, t, d, lp, 8);
  v.osc('sawtooth', f * 2, null, t, d, v.gain(lp, 0.35), 3);
  if (boss) v.osc('sine', f, null, t, d, v.env(v.out, 0.6, t, 0.4, d - 0.4));
}

export function comboCallout(e: Engine, tier: number): void {
  const v = e.voice({ id: 'combo', bus: 'sfxDry', gain: 0.3, reverb: 0.3 });
  if (!v) return;
  const t = v.t;
  const bp = v.filter('bandpass', 400, 1.5, v.env(v.out, 0.8, t, 0.15, 0.08));
  bp.frequency.setValueAtTime(400, t);
  bp.frequency.exponentialRampToValueAtTime(4000, t + 0.2);
  v.noise('white', t, 0.24, bp);
  const root = 98 * semi([0, 3, 5, 7][Math.max(0, Math.min(3, tier))]);
  const c = t + 0.15;
  const lp = v.filter('lowpass', 2200, 1, v.shaper('soft', v.env(v.out, 0.5, c, 0.005, 0.6)));
  for (const f of [root, root * 1.5, root * 2]) {
    v.osc('sawtooth', f, null, c, 0.62, lp, -6);
    v.osc('sawtooth', f, null, c, 0.62, lp, 6);
  }
  v.osc('sine', root / 2, null, c, 0.5, v.env(v.out, 0.6, c, 0.005, 0.5));
}

export function overchargeOn(e: Engine): void {
  const v = e.voice({ id: 'overcharge', bus: 'sfxDry', gain: 0.3, reverb: 0.35 });
  if (!v) return;
  const t = v.t;
  const lp = v.filter('lowpass', 500, 4, v.env(v.out, 0.6, t, 0.4, 0.35));
  lp.frequency.setValueAtTime(500, t);
  lp.frequency.exponentialRampToValueAtTime(7000, t + 0.6);
  v.osc('sawtooth', 110, 440, t, 0.75, lp, -10);
  v.osc('sawtooth', 165, 660, t, 0.75, lp, 10);
  const arp = [523, 659, 784, 1047];
  arp.forEach((f, i) => v.osc('triangle', f, null, t + 0.1 + i * 0.08, 0.2, v.env(v.out, 0.35, t + 0.1 + i * 0.08, 0.003, 0.2)));
  v.osc('sine', 80, 40, t, 0.3, v.env(v.out, 0.8, t, 0.003, 0.3));
}

export function overchargeOff(e: Engine): void {
  const v = e.voice({ id: 'overcharge', bus: 'sfxDry', gain: 0.18, reverb: 0.2 });
  if (!v) return;
  v.osc('sawtooth', 440, 110, v.t, 0.4, v.filter('lowpass', 1500, 2, v.env(v.out, 0.6, v.t, 0.01, 0.4)));
}

export function earlyCall(e: Engine): void {
  const v = e.voice({ id: 'earlyCall', bus: 'ui', gain: 0.5 });
  if (!v) return;
  const t = v.t;
  v.osc('triangle', 587, null, t, 0.07, v.env(v.out, 0.6, t, 0.002, 0.07));
  v.osc('triangle', 880, null, t + 0.07, 0.14, v.env(v.out, 0.6, t + 0.07, 0.002, 0.14));
  v.osc('sine', 110, 60, t, 0.1, v.env(v.out, 0.6, t, 0.002, 0.1));
}

export function turretStun(e: Engine, p: P): void {
  const v = e.voice({ id: 'stun', pan: p.pan, gain: 0.14, reverb: 0.1 });
  if (!v) return;
  const t = v.t;
  const am = v.gain(v.out, 0);
  v.osc('square', 38, null, t, 0.28, v.gain(am.gain, 1));
  v.noise('white', t, 0.28, v.filter('bandpass', 3200, 2, v.env(am, 1, t, 0.005, 0.28)));
  v.osc('sawtooth', 180, 90, t, 0.2, v.filter('lowpass', 1500, 1, v.env(v.out, 0.3, t, 0.002, 0.2)));
}

export function solitePickup(e: Engine, step: number): void {
  const v = e.voice({ id: 'pickup', bus: 'ui', gain: 0.14, reverb: 0.1 });
  if (!v) return;
  const f = 1568 * semi(Math.min(7, step));
  v.osc('sine', f, null, v.t, 0.03, v.env(v.out, 1, v.t, 0.001, 0.03));
  v.osc('sine', f * 2, null, v.t, 0.02, v.env(v.out, 0.25, v.t, 0.001, 0.02));
}

export function stinger(e: Engine, won: boolean): void {
  const v = e.voice({ id: 'stinger', bus: 'sfxDry', gain: 0.3, reverb: 0.5 });
  if (!v) return;
  const t = v.t;
  const notes = won ? [293.7, 370, 440, 587.3] : [293.7, 277.2, 261.6, 196];
  notes.forEach((f, i) => {
    const s = t + i * (won ? 0.12 : 0.2);
    const lp = v.filter('lowpass', won ? 3000 : 1200, 1, v.env(v.out, 0.45, s, 0.005, won ? 0.5 : 0.6));
    v.osc('sawtooth', f, null, s, won ? 0.52 : 0.62, lp, -6);
    v.osc('sawtooth', f, null, s, won ? 0.52 : 0.62, lp, 6);
  });
  const c = t + (won ? 0.48 : 0.8);
  const chord = won ? [146.8, 220, 293.7, 370] : [73.4, 110, 146.8, 174.6];
  const lp = v.filter('lowpass', won ? 2500 : 700, 1, v.env(v.out, 0.5, c, 0.02, 1.8));
  for (const f of chord) v.osc('sawtooth', f, null, c, 1.82, lp, (Math.random() - 0.5) * 14);
  v.osc('sine', won ? 73.4 : 36.7, null, c, 1.6, v.env(v.out, 0.7, c, 0.01, 1.6));
}

// ---------------------------------------------------------------- UI

export function uiBuild(e: Engine): void {
  const v = e.voice({ id: 'uiBuild', bus: 'ui', gain: 0.6 });
  if (!v) return;
  const t = v.t;
  v.osc('sine', 120, 50, t, 0.18, v.env(v.out, 1, t, 0.002, 0.18));
  v.noise('brown', t, 0.12, v.filter('lowpass', 600, 0.7, v.env(v.out, 0.6, t, 0.002, 0.12)));
  v.osc('triangle', 2400, 1800, t, 0.012, v.env(v.out, 0.4, t, 0.0005, 0.012));
}

export function uiUpgrade(e: Engine): void {
  const v = e.voice({ id: 'uiUpgrade', bus: 'ui', gain: 0.45, reverb: 0.2 });
  if (!v) return;
  const t = v.t;
  [523.3, 659.3, 784].forEach((f, i) => {
    const s = t + i * 0.06;
    v.osc('triangle', f, null, s, i === 2 ? 0.2 : 0.07, v.env(v.out, 0.8, s, 0.003, i === 2 ? 0.2 : 0.07));
  });
  v.osc('sine', 130, 65, t, 0.1, v.env(v.out, 0.5, t, 0.002, 0.1));
}

export function uiSell(e: Engine): void {
  const v = e.voice({ id: 'uiSell', bus: 'ui', gain: 0.45 });
  if (!v) return;
  const t = v.t;
  v.osc('triangle', 659.3, null, t, 0.08, v.env(v.out, 0.8, t, 0.003, 0.08));
  v.osc('triangle', 440, null, t + 0.08, 0.12, v.env(v.out, 0.8, t + 0.08, 0.003, 0.12));
  for (let i = 0; i < 3; i++) {
    const s = t + 0.18 + i * 0.05;
    v.osc('sine', 2000, null, s, 0.02, v.env(v.out, 0.5, s, 0.001, 0.02));
  }
}

export function uiDeny(e: Engine): void {
  const v = e.voice({ id: 'uiDeny', bus: 'ui', gain: 0.35 });
  if (!v) return;
  v.osc('square', 140, null, v.t, 0.09, v.filter('lowpass', 1200, 0.7, v.env(v.out, 1, v.t, 0.002, 0.09)));
}

export function uiClick(e: Engine): void {
  const v = e.voice({ id: 'uiClick', bus: 'ui', gain: 0.3 });
  if (!v) return;
  v.osc('triangle', 1400, 900, v.t, 0.02, v.env(v.out, 1, v.t, 0.0005, 0.02));
}

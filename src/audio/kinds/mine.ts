// Mine Layer sounds (PHASE3 §P3-B), local recipes on the Engine voice API. Seed: a hollow launcher "thoomp" with a
// click (voice id 'clank'). Detonation: crack + brown-noise body through a falling low-pass + sub + a short gravel
// rattle. Chains climb in pitch (+2 semitones per link inside CHAIN_GAP s, capped) so a field going off reads as a
// rising drum roll. Cluster mines are tighter and higher (id 'bomblet'); Tremor charges add a long seismic sub
// (id 'explBig').
import type { Engine } from '../engine';
import type { P } from '../synth';
import type { ProjectileSfx, TurretSfx } from './types';

const CHAIN_GAP = 0.4;
const CHAIN_MAX = 8;
let lastAt = -1;
let link = 0;

function seedThoomp(e: Engine, p: P): void {
  const v = e.voice({ id: 'clank', pan: p.pan, gain: 0.22 * (p.gain ?? 1), reverb: 0.12 });
  if (!v) return;
  const t = v.t, k = p.pitch;
  v.osc('sine', 210 * k, 80 * k, t, 0.14, v.env(v.out, 1.0, t, 0.002, 0.14));
  v.noise('brown', t, 0.08, v.filter('lowpass', 700, 0.8, v.env(v.out, 0.7, t, 0.002, 0.08)));
  v.osc('square', 1900 * k, 1700 * k, t + 0.005, 0.015, v.filter('highpass', 1200, 0.7, v.env(v.out, 0.25, t + 0.005, 0.0005, 0.015)));
}

function mineBlast(e: Engine, p: P, r: number): void {
  const now = e.now;
  link = now - lastAt < CHAIN_GAP ? Math.min(CHAIN_MAX, link + 1) : 0;
  lastAt = now;
  const cluster = r < 2.8;
  const tremor = r >= 4;
  const id = tremor ? 'explBig' : cluster ? 'bomblet' : 'explMed';
  const v = e.voice({ id, pan: p.pan, gain: (tremor ? 0.7 : cluster ? 0.32 : 0.5) * (p.gain ?? 1) * (1 + link * 0.04), reverb: 0.3 });
  if (!v) return;
  const t = v.t;
  const k = p.pitch * Math.pow(2, (link * 2) / 12) * (cluster ? 1.3 : tremor ? 0.75 : 1);
  const len = cluster ? 0.3 : tremor ? 1.2 : 0.55;
  // crack
  v.noise('white', t, 0.01, v.env(v.out, 0.8, t, 0.0005, 0.01));
  // body
  const lp = v.filter('lowpass', 2200, 0.9, v.env(v.out, 0.9, t, 0.003, len));
  lp.frequency.setValueAtTime(2200 * k, t);
  lp.frequency.exponentialRampToValueAtTime(110, t + len);
  v.noise('brown', t, len, tremor ? v.shaper('soft', lp) : lp, 0.9 + 0.2 * k);
  // sub
  v.osc('sine', 95 * k, 32, t, len * 0.7, v.env(v.out, 1.0, t, 0.002, len * 0.7));
  // gravel rattle: a few short high-passed noise grains
  for (let i = 0; i < (cluster ? 2 : 4); i++) {
    const g = t + 0.06 + i * 0.045 + Math.random() * 0.02;
    v.noise('white', g, 0.02, v.filter('bandpass', 2500 + Math.random() * 2500, 1.5, v.env(v.out, 0.18, g, 0.001, 0.02)));
  }
  if (tremor) {
    // seismic roll
    v.osc('sine', 42, 24, t + 0.05, 1.4, v.env(v.out, 0.9, t + 0.05, 0.05, 1.35));
    v.noise('brown', t + 0.1, 1.2, v.filter('lowpass', 180, 0.7, v.env(v.out, 0.8, t + 0.1, 0.1, 1.1)));
  }
}

export const MINE_SFX: TurretSfx = {
  onEvent: (e, p, ev) => { if (ev.t === 'mineSeed') seedThoomp(e, p); },
};

export const MINE_CHARGE_SFX: ProjectileSfx = {
  explode: (e, p, ev) => mineBlast(e, p, ev.r),
};

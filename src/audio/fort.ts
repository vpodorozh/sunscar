// Fortress Works sounds (docs/tech/FORTRESS.md §6), all synthesised:
//  forge      a glassy anvil clink, +1 semitone for each forge within 1 s of the last (cap +12)
//  fortify    a heavy mechanical lock and a rising fifth
//  gun        a short dry tick, at most 10 per second, −12 dB
//  plate      metal-and-glass shatter
//  flashCast  a 0.5 s rising whine
//  flash      sub-bass drop, bright shimmer tail, a short duck of everything else
import type { FortEventKind, GameEvent } from '../sim/events';
import type { Engine } from './engine';
import type { P } from './synth';

type FortEvent = Extract<GameEvent, { t: 'fort' }>;
const semi = (n: number) => Math.pow(2, n / 12);

let forgeStep = 0;
let lastForge = -10;
let gunWindow = 0;
let gunCount = 0;

function forge(e: Engine, p: P): void {
  const now = e.ctx.currentTime;
  forgeStep = now - lastForge < 1 ? Math.min(12, forgeStep + 1) : 0;
  lastForge = now;
  const v = e.voice({ id: 'forge', bus: 'ui', pan: p.pan * 0.4, gain: 0.42, reverb: 0.35 });
  if (!v) return;
  const t = v.t;
  const k = semi(forgeStep);
  // hammer transient
  v.noise('white', t, 0.01, v.filter('highpass', 3000, 0.7, v.env(v.out, 0.6, t, 0.0005, 0.01)));
  // glassy partials (inharmonic, long decay)
  for (const [f, a, d] of [[1318, 0.5, 0.5], [2093, 0.3, 0.4], [3322, 0.18, 0.3], [4699, 0.1, 0.22]] as const) {
    v.osc('sine', f * k, f * k * 0.998, t, d, v.env(v.out, a, t, 0.001, d));
  }
  v.osc('triangle', 330 * k, 300 * k, t, 0.08, v.env(v.out, 0.25, t, 0.001, 0.08));
}

function fortify(e: Engine, p: P): void {
  const v = e.voice({ id: 'fortify', bus: 'sfxDry', pan: p.pan * 0.5, gain: 0.7, reverb: 0.35 });
  if (!v) return;
  const t = v.t;
  // mechanical lock: two clunks
  for (const s of [t, t + 0.07]) {
    v.noise('brown', s, 0.09, v.filter('lowpass', 900, 1.2, v.env(v.out, 0.9, s, 0.001, 0.09)));
    v.osc('square', 95, 60, s, 0.08, v.filter('lowpass', 700, 1, v.env(v.out, 0.5, s, 0.001, 0.08)));
  }
  v.osc('sine', 60, 38, t, 0.35, v.shaper('soft', v.env(v.out, 0.8, t, 0.002, 0.35)));
  // rising fifth (D → A), bright
  [[293.7, 0.12], [440, 0.22]].forEach(([f, dt], i) => {
    const s = t + 0.12 + i * 0.1;
    const lp = v.filter('lowpass', 3200, 1, v.env(v.out, 0.35, s, 0.004, i ? 0.55 : 0.2));
    v.osc('sawtooth', f!, null, s, (i ? 0.55 : 0.2) + 0.02, lp, -6);
    v.osc('sawtooth', f!, null, s, (i ? 0.55 : 0.2) + 0.02, lp, 6);
    void dt;
  });
  v.osc('sine', 1760, 1760, t + 0.22, 0.6, v.env(v.out, 0.08, t + 0.22, 0.01, 0.6));
}

function gun(e: Engine, p: P): void {
  const now = e.ctx.currentTime;
  if (now - gunWindow >= 1) { gunWindow = now; gunCount = 0; }
  if (++gunCount > 10) return;
  const v = e.voice({ id: 'wallGun', pan: p.pan, gain: 0.25, reverb: 0 }); // ≈ −12 dB against the turret shots
  if (!v) return;
  const t = v.t;
  v.noise('white', t, 0.02, v.filter('bandpass', 2600, 1.4, v.env(v.out, 0.8, t, 0.0005, 0.02)));
  v.osc('square', 900, 500, t, 0.025, v.filter('lowpass', 2400, 0.8, v.env(v.out, 0.25, t, 0.0005, 0.025)));
}

function plate(e: Engine, p: P): void {
  const v = e.voice({ id: 'plate', bus: 'sfxDry', pan: p.pan, gain: 0.55, reverb: 0.25 });
  if (!v) return;
  const t = v.t;
  // metal hit
  for (const f of [190, 287, 431]) v.osc('square', f, f * 0.96, t, 0.35, v.filter('lowpass', 2000, 1, v.env(v.out, 0.15, t, 0.001, 0.35)));
  v.noise('brown', t, 0.12, v.filter('lowpass', 1200, 0.8, v.env(v.out, 0.6, t, 0.001, 0.12)));
  // glass: bright noise burst + scattered tinkles
  v.noise('white', t, 0.18, v.filter('highpass', 4000, 0.7, v.env(v.out, 0.45, t, 0.001, 0.18)));
  for (let i = 0; i < 5; i++) {
    const s = t + 0.03 + i * 0.035 + Math.random() * 0.02;
    const f = 2600 + Math.random() * 2400;
    v.osc('sine', f, f * 0.99, s, 0.08, v.env(v.out, 0.12, s, 0.001, 0.08));
  }
}

function flashCast(e: Engine, p: P, ev: FortEvent): void {
  const v = e.voice({ id: 'flashRise', bus: 'sfxDry', pan: p.pan * 0.3, gain: 0.4, reverb: 0.4 });
  if (!v) return;
  const t = v.t;
  const d = Math.max(0.2, ev.a);
  const g = v.track(v.ctx.createGain());
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + d);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.05);
  g.connect(v.out);
  v.osc('sine', 330, 1980, t, d + 0.05, g);
  v.osc('triangle', 331, 1990, t, d + 0.05, v.gain(g, 0.5), 9);
  const bp = v.filter('bandpass', 1200, 2, v.gain(g, 0.5));
  bp.frequency.setValueAtTime(800, t);
  bp.frequency.exponentialRampToValueAtTime(7000, t + d);
  v.noise('white', t, d + 0.05, bp);
}

function flash(e: Engine, p: P): void {
  const v = e.voice({ id: 'flash', bus: 'sfxDry', pan: p.pan * 0.2, gain: 0.85, reverb: 0.55 });
  if (!v) return;
  const t = v.t;
  // sub-bass drop
  v.osc('sine', 90, 24, t, 1.4, v.shaper('soft', v.env(v.out, 1.0, t, 0.004, 1.4)));
  v.noise('brown', t, 0.5, v.filter('lowpass', 500, 0.8, v.env(v.out, 0.7, t, 0.002, 0.5)));
  v.noise('white', t, 0.03, v.filter('highpass', 2500, 0.7, v.env(v.out, 0.7, t, 0.0005, 0.03)));
  // bright shimmer tail: an emerald chord of detuned sines
  for (const f of [1174.7, 1568, 1760, 2349.3, 3136]) {
    v.osc('sine', f, f * 1.002, t + 0.02, 1.6, v.env(v.out, 0.07, t + 0.02, 0.02, 1.6));
    v.osc('sine', f * 1.004, f, t + 0.02, 1.6, v.env(v.out, 0.05, t + 0.02, 0.02, 1.6));
  }
  e.duckSfx(t, -8, 0.3);
}

export const FORT_SFX: Record<FortEventKind, ((e: Engine, p: P, ev: FortEvent) => void) | undefined> = {
  forge: (e, p) => forge(e, p),
  fortify: (e, p) => fortify(e, p),
  gun: (e, p) => gun(e, p),
  plate: (e, p) => plate(e, p),
  flashCast: (e, p, ev) => flashCast(e, p, ev),
  flash: (e, p) => flash(e, p),
};

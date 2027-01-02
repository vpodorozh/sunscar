// MAPS2 map-mechanic sounds (§5.5), keyed by the 'mech' event kind; Sfx.handle routes one case here. Synthesised
// like the kind sounds: grow chime / wither tone / ford plip; flood horn, surge whoosh, drain gurgle, submerge blub;
// gate grind + thud, bloom chord; (CAMPAIGN D) vein tick, spent-vein crack.
import type { GameEvent } from '../sim/events';
import type { Engine } from './engine';
import type { P } from './synth';

type MechEvent = Extract<GameEvent, { t: 'mech' }>;
type MechSfx = (e: Engine, p: P, ev: MechEvent) => void;

const semi = (n: number) => Math.pow(2, n / 12);

function chime(e: Engine, p: P, notes: number[], base: number, gain: number, step = 0.09): void {
  const v = e.voice({ id: 'mech', pan: p.pan, gain, reverb: 0.35 });
  if (!v) return;
  notes.forEach((n, i) => {
    const t = v.t + i * step;
    v.osc('sine', base * semi(n), null, t, 0.6, v.env(v.out, 0.5, t, 0.004, 0.6));
    v.osc('triangle', base * 2 * semi(n), null, t, 0.3, v.env(v.out, 0.12, t, 0.004, 0.3));
  });
}

let plipT = 0;
// ── CAMPAIGN D: Veinfall ──
let veinT = 0;
let veinStep = 0;
// ── end CAMPAIGN D ──

export const MECH_SFX: Partial<Record<MechEvent['k'], MechSfx>> = {
  grow(e, p, ev) {
    if (ev.b >= 5) chime(e, p, [0, 4, 7, 12], 523, 0.26, 0.07);
    else chime(e, p, [0, 5], 440 * semi(ev.b * 2), 0.18);
  },
  wither(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.2, reverb: 0.2 });
    if (!v) return;
    v.osc('triangle', 520, 180, v.t, 0.45, v.env(v.out, 0.5, v.t, 0.01, 0.45));
  },
  ford(e, p) {
    const now = e.now;
    if (now - plipT < 0.125) return;
    plipT = now;
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.12, reverb: 0.2 });
    if (!v) return;
    const f = 700 + Math.random() * 500;
    v.osc('sine', f, f * 2.2, v.t, 0.09, v.env(v.out, 0.6, v.t, 0.002, 0.09));
  },
  floodWarn(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.3, reverb: 0.45 });
    if (!v) return;
    const t = v.t;
    v.osc('sawtooth', 98, 92, t, 1.6, v.filter('lowpass', 500, 1, v.env(v.out, 0.5, t, 0.25, 1.4)));
    v.osc('sawtooth', 98 * semi(7), 92 * semi(7), t, 1.6, v.filter('lowpass', 500, 1, v.env(v.out, 0.3, t, 0.25, 1.4)));
    v.noise('brown', t, 2.4, v.filter('lowpass', 160, 0.7, v.env(v.out, 0.8, t, 1.2, 1.2)));
  },
  floodSurge(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.34, reverb: 0.3 });
    if (!v) return;
    const t = v.t;
    const f = v.filter('bandpass', 400, 0.8, v.env(v.out, 0.9, t, 0.3, 2.6));
    v.noise('white', t, 3, f);
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(1800, t + 0.6);
    f.frequency.exponentialRampToValueAtTime(500, t + 3);
    v.noise('brown', t, 3, v.filter('lowpass', 200, 0.7, v.env(v.out, 0.9, t, 0.1, 2.8)));
  },
  submerge(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.16, reverb: 0.25 });
    if (!v) return;
    v.osc('sine', 180, 90, v.t, 0.25, v.env(v.out, 0.7, v.t, 0.005, 0.25));
  },
  floodDrain(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.18, reverb: 0.3 });
    if (!v) return;
    for (let i = 0; i < 4; i++) {
      const t = v.t + i * 0.18 + Math.random() * 0.05;
      const f = 240 + Math.random() * 160;
      v.osc('sine', f, f * 0.5, t, 0.14, v.env(v.out, 0.5, t, 0.004, 0.14));
    }
  },
  gate(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.3, reverb: 0.3 });
    if (!v) return;
    const t = v.t;
    v.noise('brown', t, 0.5, v.filter('bandpass', 260, 1.2, v.env(v.out, 0.8, t, 0.05, 0.45))); // grind
    const s = t + 0.48;
    v.osc('sine', 90, 40, s, 0.3, v.env(v.out, 1, s, 0.002, 0.3)); // thud
    v.noise('brown', s, 0.2, v.filter('lowpass', 600, 0.7, v.env(v.out, 0.6, s, 0.002, 0.2)));
  },
  bloom(e, p) {
    chime(e, p, [0, 7, 11, 16], 392, 0.2, 0.05);
  },
  // ── CAMPAIGN D: Veinfall (§3.3): the Solite pickup tick an octave up (rising on a run), a dry crack when a vein dies ──
  vein(e, p) {
    const now = e.now;
    if (now - veinT < 0.07) return;
    veinStep = now - veinT < 0.4 ? Math.min(7, veinStep + 1) : 0;
    veinT = now;
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.1, reverb: 0.15 });
    if (!v) return;
    const f = 1568 * 2 * semi(veinStep);
    v.osc('sine', f, null, v.t, 0.04, v.env(v.out, 1, v.t, 0.001, 0.04));
    v.osc('triangle', f * 1.5, null, v.t + 0.03, 0.05, v.env(v.out, 0.35, v.t + 0.03, 0.001, 0.05));
  },
  veinDry(e, p) {
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.26, reverb: 0.3 });
    if (!v) return;
    const t = v.t;
    v.noise('white', t, 0.12, v.filter('bandpass', 2400, 1.4, v.env(v.out, 0.9, t, 0.001, 0.12))); // crack
    v.noise('brown', t, 0.35, v.filter('lowpass', 420, 0.8, v.env(v.out, 0.7, t, 0.002, 0.35)));
    v.osc('sine', 110, 55, t, 0.3, v.env(v.out, 0.6, t, 0.002, 0.3)); // the seam goes dark
  },
  // ── end CAMPAIGN D ──
};

// ── CAMPAIGN C ── Mirror Flats sun beam, Emerald Terraces vents
/** Vent hiss: at most one every 0.2 s. */
let ventT = 0;

Object.assign(MECH_SFX, {
  beamMove(e, p) {
    // mirrors turning: a soft rising metallic shimmer
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.16, reverb: 0.4 });
    if (!v) return;
    const t = v.t;
    v.osc('triangle', 660, 990, t, 0.5, v.env(v.out, 0.4, t, 0.05, 0.45));
    v.osc('sine', 1320, 1980, t + 0.05, 0.45, v.env(v.out, 0.2, t + 0.05, 0.05, 0.4));
    v.noise('white', t, 0.5, v.filter('highpass', 5000, 0.7, v.env(v.out, 0.18, t, 0.1, 0.4)));
  },
  beamOn(e, p) {
    // the beam lands: a bright chord swelling over a searing hiss
    chime(e, p, [0, 7, 12], 587, 0.16, 0.03);
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.2, reverb: 0.3 });
    if (!v) return;
    const f = v.filter('bandpass', 2400, 0.9, v.env(v.out, 0.7, v.t, 0.02, 0.9));
    v.noise('white', v.t, 1, f);
    f.frequency.setValueAtTime(3600, v.t);
    f.frequency.exponentialRampToValueAtTime(1400, v.t + 0.9);
  },
  erupt(e, p, ev) {
    if (e.now - ventT < 0.2) return;
    ventT = e.now;
    // deep thump, then the roar of the water column and a falling splash
    const v = e.voice({ id: 'mech', pan: p.pan, gain: 0.34, reverb: 0.35 });
    if (!v) return;
    const t = v.t;
    v.osc('sine', 70, 34, t, 0.45, v.env(v.out, 1, t, 0.003, 0.45));
    v.noise('brown', t, 0.35, v.filter('lowpass', 420, 0.8, v.env(v.out, 0.8, t, 0.004, 0.32)));
    const roar = v.filter('bandpass', 900, 0.6, v.env(v.out, 0.7 + Math.min(0.3, ev.b * 0.03), t + 0.03, 0.08, 1.4));
    v.noise('white', t + 0.03, 1.5, roar);
    roar.frequency.setValueAtTime(600, t);
    roar.frequency.exponentialRampToValueAtTime(2200, t + 0.25);
    roar.frequency.exponentialRampToValueAtTime(700, t + 1.5);
  },
} satisfies Partial<Record<MechEvent['k'], MechSfx>>);
// ── end CAMPAIGN C ──

// MAPS2 map-mechanic fx (§2.5, §3.5, §4.6), keyed by the 'mech' event kind. Juice.handle routes one case here.
// Budgeted like the kind fx: spend api.budget, skip optional work at 0.
import type { GameEvent } from '../sim/events';
import type { GameState } from '../sim/types';
import type { FxApi } from './kinds/types';
import { preset } from './particles';

type MechEvent = Extract<GameEvent, { t: 'mech' }>;
type MechFx = (api: FxApi, e: MechEvent, s: GameState) => void;

const LEAF = preset(0xc8ff9a, 0x4f9a3a, { i0: 2.4, i1: 1.2, s0: 0.34, s1: 0.18, drag: 2.2, grav: -6 });
const DRY = preset(0xc8a060, 0x7a5a30, { i0: 1, i1: 0.6, s0: 0.3, s1: 0.2, drag: 2.5, grav: -5 });
const SPLASH = preset(0xf0fbff, 0x7fc8d0, { i0: 2, i1: 1, s0: 0.28, s1: 0.1, drag: 1.6, grav: -20 });
const FOAM = preset(0xf4f0e4, 0xd8d0bc, { alpha: 0.5, s0: 1.2, s1: 3.2, drag: 2.2, grav: 1.2 });
const BLOOM = preset(0xe8fff8, 0x5affc0, { i0: 5, i1: 2, s0: 0.3, s1: 0.06, drag: 1.2, grav: 2 });
const GATE_DUST = preset(0x6a708a, 0x3a3e54, { alpha: 0.5, s0: 1, s1: 3, drag: 2.6, grav: 0.5 });
// ── CAMPAIGN D: Veinfall presets ──
const VEIN_SPARK = preset(0xfff0b0, 0xff9a2a, { i0: 4, i1: 1.6, s0: 0.26, s1: 0.08, drag: 2.4, grav: -3 });
const VEIN_DUST = preset(0x5a3428, 0x2a1a14, { alpha: 0.55, s0: 0.8, s1: 2.4, drag: 2.4, grav: 0.4 });
/** Arc points per payout (corpse → pad) and the arc height. */
const VEIN_ARC = { steps: 5, height: 3.2 };
/** vein payouts: at most 10 arcs per second (shared clock). */
let veinT = 0;
let veinN = 0;
// ── end CAMPAIGN D ──

/** ford plips: at most 8 per second (shared clock, reset by time). */
let fordT = 0;
let fordN = 0;

export const MECH_FX: Partial<Record<MechEvent['k'], MechFx>> = {
  grow(api, e) {
    const full = e.b >= 5;
    if (api.budget.spark > 0) { api.particles.burst(LEAF, 10, e.x, 2.5, e.z, 2, 6, 0.9, { up: 0.8 }); api.budget.spark -= 10; }
    if (full) {
      api.ground.ring(e.x, e.z, 1, 7, 0.6, 0xffd080, 1.6, 0.5);
      if (api.budget.lights > 0) { api.lights.flash(e.x, 3, e.z, 0xffc060, 260, 0.35, 12); api.budget.lights--; }
    }
  },
  wither(api, e) {
    if (api.budget.spark > 0) { api.particles.burst(DRY, 8, e.x, 3, e.z, 1, 3, 1.2, { up: 0.3 }); api.budget.spark -= 8; }
  },
  ford(api, e, s) {
    if (s.time - fordT > 1) { fordT = s.time; fordN = 0; }
    if (fordN >= 8 || api.budget.spark <= 0) return;
    fordN++;
    api.particles.burst(SPLASH, 6, e.x, 0.3, e.z, 2, 5, 0.5, { up: 0.9 });
    api.budget.spark -= 6;
  },
  floodWarn(api, e) {
    if (api.budget.smoke > 0) { api.smoke.burst(FOAM, 8, e.x, 0.8, e.z, 1, 4, 1.4, { up: 0.6, jitter: 4 }); api.budget.smoke -= 8; }
  },
  floodSurge(api, e) {
    api.addTrauma(0.35, e.x, e.z);
    if (api.budget.smoke > 0) { api.smoke.burst(FOAM, 16, e.x, 1, e.z, 3, 9, 1.6, { up: 0.5, jitter: 6 }); api.budget.smoke -= 16; }
  },
  swept(api, e) {
    if (api.budget.smoke > 0) { api.smoke.burst(FOAM, 3, e.x, 0.8, e.z, 1, 3, 0.9, { up: 0.6 }); api.budget.smoke -= 3; }
    if (api.budget.spark > 0) { api.particles.burst(SPLASH, 6, e.x, 0.6, e.z, 3, 7, 0.6, { up: 0.8 }); api.budget.spark -= 6; }
    api.enemies.onSwept(e.a, e.x, e.z);
  },
  submerge(api, e) {
    api.ground.ring(e.x, e.z, 1, 4, 0.5, 0x9fe0ff, 1.2, 0.4);
    if (api.budget.spark > 0) { api.particles.burst(SPLASH, 8, e.x, 0.6, e.z, 2, 5, 0.6, { up: 0.9 }); api.budget.spark -= 8; }
  },
  floodDry(api, e) {
    if (api.budget.smoke > 0) { api.smoke.burst(api.PR.steam!, 6, e.x, 0.6, e.z, 0.5, 2, 1.6, { up: 0.8, jitter: 8 }); api.budget.smoke -= 6; }
  },
  gate(api, e) {
    api.addTrauma(0.15, e.x, e.z);
    if (api.budget.smoke > 0) {
      for (const dz of [-5, 5]) api.smoke.burst(GATE_DUST, 6, e.x, 0.5, e.z + dz, 1, 4, 0.9, { up: 0.4, jitter: 2 });
      api.budget.smoke -= 12;
    }
  },
  // ── CAMPAIGN D: Veinfall (§3.3): a short arc of Solite sparks from the corpse to the vein pad; a spent vein cracks ──
  vein(api, e, s) {
    const pad = s.pads[e.a];
    if (!pad) return;
    if (s.time - veinT > 1) { veinT = s.time; veinN = 0; }
    if (veinN >= 10 || api.budget.spark <= 0) return;
    veinN++;
    const n = VEIN_ARC.steps;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const x = e.x + (pad.x - e.x) * k;
      const z = e.z + (pad.z - e.z) * k;
      const y = 0.8 + Math.sin(k * Math.PI) * VEIN_ARC.height;
      api.particles.burst(VEIN_SPARK, 2, x, y, z, 0.3, 1.2, 0.35 + k * 0.25, { up: 0.5 });
    }
    api.budget.spark -= n * 2;
    api.ground.ring(pad.x, pad.z, 1.4, 2.6, 0.35, 0xffb43c, 1.4, 0.3);
  },
  veinDry(api, e) {
    api.addTrauma(0.12, e.x, e.z);
    api.ground.ring(e.x, e.z, 1, 5, 0.6, 0x5a2a1a, 1, 0.5);
    if (api.budget.smoke > 0) { api.smoke.burst(VEIN_DUST, 10, e.x, 0.6, e.z, 1, 4, 1.0, { up: 0.5, jitter: 3 }); api.budget.smoke -= 10; }
    if (api.budget.spark > 0) { api.particles.burst(VEIN_SPARK, 8, e.x, 0.8, e.z, 2, 6, 0.5, { up: 0.7 }); api.budget.spark -= 8; }
  },
  // ── end CAMPAIGN D ──
  bloom(api, e) {
    if (api.budget.spark > 0) { api.particles.burst(BLOOM, 18, e.x, 1.5, e.z, 2, 7, 1.0, { up: 0.9, jitter: 6 }); api.budget.spark -= 18; }
    if (api.budget.lights > 0) { api.lights.flash(e.x, 3, e.z, 0x5affc0, 300, 0.4, 16); api.budget.lights--; }
  },
};

// ── CAMPAIGN C ── Mirror Flats sun beam, Emerald Terraces vents
const SUN_SPARK = preset(0xfff6d8, 0xffa040, { i0: 3.2, i1: 1.4, s0: 0.3, s1: 0.08, drag: 1.4, grav: 2.5 });
const GLINT = preset(0xffffff, 0xcfe8ff, { i0: 4, i1: 1.5, s0: 0.42, s1: 0.05, drag: 2.5, grav: 0 });
const SPOUT = preset(0xf4fcff, 0x8fd8d8, { i0: 1.6, i1: 0.9, s0: 0.34, s1: 0.14, drag: 0.9, grav: -16 });
const VENT_STEAM = preset(0xf6f8f2, 0xdfe8dc, { alpha: 0.45, s0: 1.4, s1: 4.2, drag: 1.8, grav: 1.6 });

const sweptBase = MECH_FX.swept;
Object.assign(MECH_FX, {
  beamMove(api, e) {
    // the mirrors start turning: a short glint where the beam is heading
    api.ground.ring(e.x, e.z, 1, 6, 0.6, 0xfff0c0, 1.2, 0.5);
    if (api.budget.spark > 0) { api.particles.burst(GLINT, 6, e.x, 1.2, e.z, 1, 3, 0.5, { up: 0.6, jitter: 5 }); api.budget.spark -= 6; }
  },
  beamOn(api, e) {
    // the beam lands: a flash and a spray of hot sparks along the zone
    api.addTrauma(0.12, e.x, e.z);
    api.ground.ring(e.x, e.z, 2, 9, 0.7, 0xffc060, 1.8, 0.6);
    if (api.budget.spark > 0) { api.particles.burst(SUN_SPARK, 16, e.x, 0.6, e.z, 2, 7, 0.8, { up: 0.8, jitter: 6 }); api.budget.spark -= 16; }
    if (api.budget.lights > 0) { api.lights.flash(e.x, 3, e.z, 0xffc070, 240, 0.45, 18); api.budget.lights--; }
  },
  erupt(api, e) {
    api.addTrauma(0.3, e.x, e.z);
    api.ground.ring(e.x, e.z, 2, 11, 0.8, 0xe8fff8, 1.4, 0.6);
    if (api.budget.spark > 0) { api.particles.burst(SPOUT, 26, e.x, 1.5, e.z, 5, 14, 1.3, { up: 1.0, spread: 0.35 }); api.budget.spark -= 26; }
    if (api.budget.smoke > 0) { api.smoke.burst(VENT_STEAM, 10, e.x, 1.2, e.z, 1, 5, 2.2, { up: 0.9, jitter: 2.5 }); api.budget.smoke -= 10; }
  },
  swept(api, e, s) {
    if (e.b !== 1) { sweptBase?.(api, e, s); return; }
    // a vent throw: the enemy pops high out of the spring and lands back down the lane
    api.enemies.onSwept(e.a, e.x, e.z, 4.2);
    if (api.budget.spark > 0) { api.particles.burst(SPOUT, 4, e.x, 0.6, e.z, 3, 7, 0.6, { up: 0.9 }); api.budget.spark -= 4; }
  },
} satisfies Partial<Record<MechEvent['k'], MechFx>>);
// ── end CAMPAIGN C ──

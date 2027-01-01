// Fortress Works juice (docs/tech/FORTRESS.md §6): forge motes, purchase slams, wall-gun tracers, plate shatters and
// the Green Flash. Owns the FortressWorks model (render/fortressWorks.ts) and syncs it from the state every frame.
// Juice routes `fort` events here and calls update() once per frame.
import * as THREE from 'three';
import { FORT_TRACKS } from '../sim/data/fortress';
import { mapOf } from '../sim/map';
import type { GameEvent, GameState } from '../sim/types';
import type { CameraRig } from '../render/camera';
import type { Fortress } from '../render/fortress';
import { buildFortressWorks, OASITE, type FortressWorks } from '../render/fortressWorks';
import { groundHeight } from '../render/terrain';
import type { FxApi } from './kinds/types';
import { preset } from './particles';

type FortEvent = Extract<GameEvent, { t: 'fort' }>;

const PR = {
  green: preset(0xeafff4, OASITE, { i0: 6, i1: 2.5, s0: 0.42, s1: 0.08, drag: 2.2, grav: -12, stretch: 0.06 }),
  greenGlow: preset(0xd8ffe9, OASITE, { i0: 5, i1: 2.5, s0: 0.7, s1: 0.15, drag: 1, grav: 3 }),
  greenFlash: preset(0xffffff, OASITE, { i0: 5, i1: 2, s0: 2.6, s1: 4.2, drag: 0, grav: 0 }),
  muzzle: preset(0xf0fff6, OASITE, { i0: 7, i1: 3, s0: 0.8, s1: 1.3, drag: 0, grav: 0 }),
  shard: preset(0xeafff4, 0x7dffc4, { i0: 5, i1: 2, s0: 0.5, s1: 0.1, drag: 1.4, grav: -22, stretch: 0.09 }),
};

/** Per-flash cap on enemy sparks (up to 350 enemies are hit in one step). */
export const FLASH_SPARK_CAP = 40;
/** Wall-gun tracers per second on mobile-low. */
const LOW_TRACERS_PER_S = 12;

export interface FortressFxOpts {
  rig: CameraRig;
  /** mobile-low tier: thin the tracers. */
  low?: boolean;
  /** Reduced motion (media query or flash setting). */
  reduced(): boolean;
}

export class FortressFx {
  readonly works: FortressWorks;
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private sweepT = 0;
  private tracerBudget = LOW_TRACERS_PER_S;
  private push = 0;
  private flashRing: { x: number; z: number; t: number } | null = null;

  constructor(private readonly api: FxApi, fortress: Fortress, private readonly o: FortressFxOpts) {
    this.works = buildFortressWorks(fortress);
  }

  onEvent(e: FortEvent, s: GameState): void {
    const a = this.api;
    const w = this.works;
    switch (e.k) {
      case 'forge': {
        const c = w.coreWorld(this.v);
        // Solite motes stream in from above the gate, a crystal pops over the core
        for (let i = 0; i < 10; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 7 + Math.random() * 5;
          const x = c.x + Math.cos(ang) * r;
          const z = c.z + Math.sin(ang) * r;
          const y = c.y + 4 + Math.random() * 5;
          a.particles.emit(a.PR.moteO!, x, y, z, (c.x - x) * 2.2, (c.y - y) * 2.2, (c.z - z) * 2.2, 0.45, 0.8);
        }
        a.after(0.35, () => {
          const p = w.coreWorld(this.v2);
          a.particles.emit(PR.greenFlash, p.x, p.y, p.z, 0, 0, 0, 0.12, 1.1);
          a.particles.burst(PR.green, 18, p.x, p.y, p.z, 6, 14, 0.5, { up: 0.6 });
          w.flare();
        });
        a.addTrauma(0.08, e.x, e.z);
        break;
      }
      case 'fortify': {
        const track = FORT_TRACKS[e.a];
        const c = w.coreWorld(this.v);
        w.flare();
        a.stop(60);
        a.addTrauma(0.25, e.x, e.z);
        a.ground.ring(c.x, c.z, 2, 22, 0.6, OASITE, 2.4, 1.2);
        a.ground.ring(c.x, c.z, 1, 12, 0.4, 0xffffff, 1.6, 0.6);
        a.particles.burst(PR.greenGlow, 36, c.x, c.y - 2, c.z, 3, 10, 0.9, { up: 2, jitter: 4 });
        a.smoke.burst(a.PR.dust!, 18, c.x, 1, c.z, 4, 10, 0.9, { up: 0.2, jitter: 8 });
        if (a.budget.lights > 0) { a.lights.flash(c.x, c.y + 2, c.z, OASITE, 420, 0.4, 30); a.budget.lights--; }
        const rank = s.fort ? s.fort.array + s.fort.battery + s.fort.bastion : 0;
        const permanent = track === 'array' || track === 'battery' || track === 'bastion';
        if (permanent && [1, 3, 6, 10, 15].includes(rank)) a.postFlash(0.2, OASITE);
        if (track === 'plating') {
          const n = s.fort?.plating ?? 0;
          for (let i = Math.max(0, n - 2); i < n; i++) {
            const p = w.plateWorld(i, this.v2);
            a.particles.burst(PR.green, 10, p.x, p.y, p.z, 3, 8, 0.4, { up: 0.8 });
          }
        }
        if (track === 'flash') a.postFlash(0.12, OASITE);
        break;
      }
      case 'gun': {
        w.aim(e.a, e.x, e.z);
        if (this.o.low) { if (this.tracerBudget < 1) break; this.tracerBudget--; }
        if (a.budget.tracers-- <= 0) break;
        const m = w.gunMuzzle(e.a, this.v);
        const to = a.enemyPos(e.b, e.x, e.z, this.v2);
        a.tracer(m.x, m.y, m.z, to.x, to.y + 0.4, to.z, 0.2, OASITE, 4, 260, 5);
        a.particles.emit(PR.muzzle, m.x, m.y, m.z, 0, 0, 0, 0.04, 0.9);
        if (a.budget.spark > 0) { a.particles.burst(PR.green, 3, to.x, to.y + 0.4, to.z, 4, 10, 0.18); a.budget.spark -= 3; }
        break;
      }
      case 'plate': {
        const i = e.b; // the slab that just went (plates left = its index)
        const p = w.plateWorld(i, this.v);
        a.particles.burst(PR.shard, 26, p.x, p.y, p.z, 6, 16, 0.6, { up: 0.6 });
        a.particles.emit(PR.greenFlash, p.x, p.y, p.z, 0, 0, 0, 0.1, 1.2);
        if (a.budget.debris > 0) { a.debris.spawn(p.x, p.y, p.z, 6, 8, 0x7a6d5e, 0.3, 0.3); a.budget.debris -= 6; }
        a.postFlash(0.12, OASITE);
        a.addTrauma(0.2, p.x, p.z);
        break;
      }
      case 'flashCast': {
        const c = w.coreWorld(this.v);
        a.ground.ring(c.x, c.z, 20, 3, e.a, OASITE, 2.2, 1.5);
        a.particles.burst(PR.greenGlow, 40, c.x, c.y + 4, c.z, 2, 6, e.a + 0.2, { up: 3, jitter: 2 });
        if (!this.o.reduced()) this.push = e.a;
        break;
      }
      case 'flash': {
        const reduced = this.o.reduced();
        const c = w.coreWorld(this.v);
        a.stop(140, true);
        a.addTrauma(0.8, c.x, c.z);
        a.postFlash(reduced ? 0.22 : 0.45, OASITE);
        a.chroma(0.6);
        if (a.budget.lights > 0) { a.lights.flash(c.x, c.y + 4, c.z, OASITE, 1200, 0.6, 90); a.budget.lights--; }
        if (!reduced) this.flashRing = { x: c.x, z: c.z, t: 0 };
        else a.ground.ring(c.x, c.z, 140, 140, 0.5, OASITE, 1.4, 3);
        // every survivor (the first FLASH_SPARK_CAP) glows green
        let n = 0;
        for (const en of s.enemies) {
          if (n >= FLASH_SPARK_CAP) break;
          if (en.hp <= 0 || en.burrowed) continue;
          const p = a.enemyPos(en.id, en.x, en.z, this.v2);
          a.particles.burst(PR.greenGlow, 4, p.x, p.y + 0.6, p.z, 1, 4, 1.0, { up: 1.5 });
          n++;
        }
        break;
      }
    }
  }

  update(s: GameState, dt: number, time: number): void {
    const a = this.api;
    const f = s.fort ?? null;
    this.works.sync(f, mapOf(s), dt, time);
    this.tracerBudget = Math.min(LOW_TRACERS_PER_S, this.tracerBudget + dt * LOW_TRACERS_PER_S);
    // ARRAY: a faint ground ring sweeps out to 30 u every 4 s
    if (f && f.array > 0 && !this.o.reduced()) {
      this.sweepT -= dt;
      if (this.sweepT <= 0) {
        this.sweepT = 4;
        const c = this.works.coreWorld(this.v);
        a.ground.ring(c.x, c.z, 4, 30, 1.6, OASITE, 0.7, 0.4);
      }
    }
    // flash: the ground ring expands from the fortress to 140 u in 0.6 s
    const r = this.flashRing;
    if (r) {
      r.t += dt;
      const k = Math.min(1, r.t / 0.6);
      const rad = 6 + 134 * (1 - (1 - k) * (1 - k));
      a.ground.ring(r.x, r.z, rad, rad, 0.05, OASITE, 3 * (1 - k) + 0.5, 2.5);
      if (r.t < 0.6 && a.budget.spark > 0) {
        for (let i = 0; i < 6; i++) {
          const ang = Math.random() * Math.PI * 2;
          const x = r.x + Math.cos(ang) * rad;
          const z = r.z + Math.sin(ang) * rad;
          a.particles.emit(PR.green, x, groundHeight(x, z) + 0.5, z, 0, 6, 0, 0.5, 1.2);
        }
        a.budget.spark -= 6;
      }
      if (r.t >= 0.6) this.flashRing = null;
    }
    // flashCast: a short 3 % camera push-in over the telegraph
    if (this.push > 0) {
      this.push = Math.max(0, this.push - dt);
      this.o.rig.fovExtra = -2 * Math.sin(Math.PI * Math.min(1, this.push / 0.5));
      if (this.push === 0) this.o.rig.fovExtra = 0;
    }
  }

  clear(): void {
    this.flashRing = null;
    this.push = 0;
  }
}

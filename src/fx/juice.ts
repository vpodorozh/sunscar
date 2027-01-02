// GameEvent → visual juice dispatch (DESIGN §10.3). One handler per event type; per-frame budgets keep
// 300-enemy waves readable. Audio is handled separately (src/audio), HUD juice in src/ui.
import * as THREE from 'three';
import { ENEMIES } from '../sim/data/enemies';
import { orbitalRadius } from '../sim/abilities';
import { mapOf } from '../sim/map';
import type { EnemyType, GameEvent, GameState, ProjectileKind, Turret } from '../sim/types';
import type { CameraRig } from '../render/camera';
import type { EnemyViews } from '../render/enemyViews';
import type { Fortress } from '../render/fortress';
import { FLYER_ALTITUDE } from '../render/geometry/builders';
import type { PostUniforms } from '../render/renderer';
import { projectileHeight } from '../render/projectileViews';
import { groundHeight } from '../render/terrain';
import type { TurretViews } from '../render/turretViews';
import { Beams } from './beams';
import { Debris } from './debris';
import { FortressFx } from './fortressFx';
import { DamageNumbers } from './damageNumbers';
import { GroundFx } from './ground';
import type { HitStop } from './hitstop';
import { LightPool } from './lights';
import { Particles, preset, tinted, type Preset } from './particles';
import { activePalette, type FxPalette } from '../render/palette';
import type { Trauma } from './shake';
import { ENEMY_FX, PROJECTILE_FX, TURRET_FX } from './kinds';
import { MECH_FX } from './mech';
import type { DeathEvent, FxApi } from './kinds/types';

// ---------- presets ----------
const PR = {
  spark: preset(0xfff2c0, 0xff7a20, { i0: 4, i1: 2, s0: 0.32, s1: 0.06, drag: 2.5, grav: -22, stretch: 0.05 }),
  hotSpark: preset(0xffffff, 0xffb050, { i0: 6, i1: 3, s0: 0.4, s1: 0.08, drag: 2, grav: -18, stretch: 0.07 }),
  cyanSpark: preset(0xe0ffff, 0x3ad1ff, { i0: 5, i1: 2.5, s0: 0.32, s1: 0.06, drag: 2.5, grav: -10, stretch: 0.06 }),
  shard: preset(0xd8fbff, 0x6ae0ff, { i0: 5, i1: 2, s0: 0.45, s1: 0.1, drag: 1.5, grav: -20, stretch: 0.09 }),
  redPop: preset(0xffb0a0, 0xff2e4d, { i0: 3, i1: 1.5, s0: 2.0, s1: 3.0, drag: 0, grav: 0 }),
  flash: preset(0xffffff, 0xffc46b, { i0: 3, i1: 1.5, s0: 2.4, s1: 3.5, drag: 0, grav: 0 }),
  muzzle: preset(0xfff4d0, 0xffa030, { i0: 7, i1: 3, s0: 1.3, s1: 2.1, drag: 0, grav: 0 }),
  fireball: preset(0xffe8c0, 0xff5a10, { i0: 3, i1: 1.6, s0: 1.0, s1: 3.5, drag: 0, grav: 2 }),
  fire: preset(0xffd090, 0xc02808, { i0: 2.6, i1: 1.0, s0: 1.2, s1: 0.4, drag: 2.8, grav: 5 }),
  ember: preset(0xffd080, 0xff3a08, { i0: 4, i1: 1.5, s0: 0.2, s1: 0.05, drag: 1.5, grav: 3, stretch: 0.02 }),
  moteO: preset(0xffc070, 0xff8a1f, { i0: 5, i1: 4, s0: 0.55, s1: 0.4, drag: 0, grav: 0 }),
  moteB: preset(0xb0f0ff, 0x3ad1ff, { i0: 5, i1: 4, s0: 0.55, s1: 0.4, drag: 0, grav: 0 }),
  blueGlow: preset(0xc8f4ff, 0x3ad1ff, { i0: 4, i1: 2, s0: 0.5, s1: 0.1, drag: 1, grav: 3 }),
  lanceSpark: preset(0xffffff, 0xff6a00, { i0: 7, i1: 3, s0: 0.5, s1: 0.08, drag: 2, grav: -12, stretch: 0.06 }),
  column: preset(0xffffff, 0xbfefff, { i0: 8, i1: 4, s0: 4, s1: 6, drag: 0, grav: 0 }),
  // normal-blended
  smoke: preset(0x6a5a4e, 0xa89480, { alpha: 0.26, s0: 1.2, s1: 3.6, drag: 1.6, grav: 1.6 }),
  darkSmoke: preset(0x3a302a, 0x8a7a6c, { alpha: 0.32, s0: 1.2, s1: 4.2, drag: 1.4, grav: 2.6 }),
  flakPuff: preset(0x1a1614, 0x3a322e, { alpha: 0.75, s0: 0.9, s1: 2.6, drag: 2.5, grav: 0.4 }),
  sand: preset(0xd9a066, 0xb88458, { alpha: 0.8, s0: 1.2, s1: 3.6, drag: 1.0, grav: -9 }),
  dust: preset(0xc89562, 0xd9a066, { alpha: 0.45, s0: 1.0, s1: 3.2, drag: 3.0, grav: 0.6 }),
  steam: preset(0xcfe8f0, 0xffffff, { alpha: 0.25, s0: 0.8, s1: 2.6, drag: 2.0, grav: 2.5 }),
};

/** Explosion / cannon-trail presets of a cosmetic palette (P2-C). 'default' returns the PR presets themselves. */
interface PalettePresets { fireball: Preset; fire: Preset; spark: Preset; hot: Preset; ember: Preset; trail: Preset; pal: FxPalette }
const palCache = new Map<string, PalettePresets>();
function palettePresets(pal: FxPalette): PalettePresets {
  let p = palCache.get(pal.id);
  if (!p) {
    p = pal.id === 'default'
      ? { fireball: PR.fireball, fire: PR.fire, spark: PR.spark, hot: PR.hotSpark, ember: PR.ember, trail: PR.fire, pal }
      : {
        fireball: tinted(PR.fireball, ...pal.fireball, 3, 1.6), fire: tinted(PR.fire, ...pal.fire, 2.6, 1.0),
        spark: tinted(PR.spark, ...pal.spark, 4, 2), hot: tinted(PR.hotSpark, ...pal.hot, 6, 3),
        ember: tinted(PR.ember, ...pal.ember, 4, 1.5), trail: tinted(PR.fire, ...pal.trail, 2.6, 1.0), pal,
      };
    palCache.set(pal.id, p);
  }
  return p;
}

/**
 * Brightness budget (release review #1 S2): the additive load (live sparks + beam segments) above LOAD_FROM ramps the
 * effects load 0 → 1 over LOAD_SPAN. The load dims additive particles and beams (down to 1 − LOAD_DIM) and eases the
 * bloom / exposure / highlight shoulder in the renderer (PostUniforms.uLoad, render/post/readability.ts).
 */
export const LOAD_FROM = 350;
export const LOAD_SPAN = 1400;
export const LOAD_DIM = 0.4;
/** Reduced flashes: extra load floor and additive gain. */
const REDUCED_LOAD = 0.35;
const REDUCED_GAIN = 0.8;

/** Target load for an additive count (pure; unit-tested). */
export function fxLoad(additive: number): number {
  return Math.min(1, Math.max(0, (additive - LOAD_FROM) / LOAD_SPAN));
}

const SMALL: Partial<Record<EnemyType, true>> = { scuttler: true, raider: true, shieldbearer: true, flitwing: true };

interface Tracer { ax: number; ay: number; az: number; bx: number; by: number; bz: number; len: number; dist: number; head: number; speed: number; w: number; r: number; g: number; b: number }
interface Beam { ax: number; ay: number; az: number; bx: number; by: number; bz: number; w: number; life: number; max: number; r: number; g: number; b: number; soft: number }
interface Arc { pts: THREE.Vector3[]; life: number; reseed: number; jag: Float32Array; forks: number }
interface Timed { t: number; fn: () => void }

export interface JuiceDeps {
  scene: THREE.Scene;
  enemies: EnemyViews;
  turrets: TurretViews;
  fortress: Fortress;
  rig: CameraRig;
  post: PostUniforms | null;
  trauma: Trauma;
  hitstop: HitStop;
  hudRoot: HTMLElement;
  nofx: boolean;
  /** Per-tier pool sizes (MOBILE §A4). Omitted = desktop values. `nofx` still overrides caps. */
  budget?: Partial<JuiceBudget>;
  speed(): number;
}

export interface JuiceBudget {
  sparks: number;
  smoke: number;
  debris: number;
  wrecks: number;
  lights: number;
  numbers: number;
  /** Chromatic aberration kicks in the final pass. */
  chroma: boolean;
}

export const DESKTOP_BUDGET: JuiceBudget = { sparks: 4096, smoke: 1536, debris: 512, wrecks: 24, lights: 8, numbers: 48, chroma: true };

export class Juice {
  readonly particles: Particles;
  readonly smoke: Particles;
  readonly beams: Beams;
  readonly ground: GroundFx;
  readonly debris: Debris;
  readonly lights: LightPool;
  readonly numbers: DamageNumbers;
  private tracers: Tracer[] = [];
  private beamFx: Beam[] = [];
  private arcs: Arc[] = [];
  private timed: Timed[] = [];
  private telegraph: { x: number; z: number; t: number; max: number } | null = null;
  private lastHit = new Map<number, number>();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private turretById = new Map<number, Turret>();
  // post state
  private flash = new THREE.Color(0, 0, 0);
  private chroma = 0;
  private damage = 0;
  private desat = 0;
  private edge = new THREE.Color(0, 0, 0);
  private stunSpark = 0;
  /** Smoothed effects load 0..1 (brightness budget). */
  private load = 0;
  private frameBudget = { spark: 0, smoke: 0, debris: 0, lights: 0, tracers: 0 };
  private readonly budget: JuiceBudget;
  private readonly baseLimits = { sparks: 0, smoke: 0, debris: 0 };
  /** Helpers handed to phase-3 fx kinds (fx/kinds, PHASE3 §P3-0). */
  readonly api: FxApi;
  /** fort: Fortress Works model + juice (FORTRESS §6). */
  readonly fortFx: FortressFx;

  constructor(private readonly d: JuiceDeps) {
    const b: JuiceBudget = { ...DESKTOP_BUDGET, ...d.budget };
    this.budget = b;
    this.particles = new Particles(b.sparks, true);
    this.smoke = new Particles(b.smoke, false);
    if (d.nofx) { this.particles.limit = Math.min(256, b.sparks); this.smoke.limit = Math.min(128, b.smoke); }
    this.beams = new Beams(2048);
    this.ground = new GroundFx();
    this.debris = new Debris(d.nofx ? Math.min(96, b.debris) : b.debris, b.wrecks);
    this.lights = new LightPool(d.scene, b.lights);
    this.numbers = new DamageNumbers(d.hudRoot, (x, y, z, out) => d.rig.project(x, y, z, out), b.numbers);
    this.api = {
      particles: this.particles, smoke: this.smoke, debris: this.debris, ground: this.ground, lights: this.lights,
      hitstop: d.hitstop, turrets: d.turrets, enemies: d.enemies, PR, budget: this.frameBudget,
      turretById: (id) => this.turretById.get(id),
      enemyPos: (id, x, z, out) => this.enemyPos(id, x, z, out),
      tracer: (...a) => this.tracer(...a),
      beam: (...a) => this.beam(...a),
      explosion: (...a) => this.explosion(...a),
      addTrauma: (a, x, z) => this.addTrauma(a, x, z),
      kick: (x, y, z) => this.d.rig.impulse(x, y, z),
      stop: (ms, boss) => this.stop(ms, boss),
      postFlash: (a, c) => this.postFlash(a, c),
      chroma: (a) => { this.chroma = Math.max(this.chroma, a); },
      after: (t, fn) => this.after(t, fn),
      deathSmall: (e, pos) => this.deathSmall(e, pos),
      deathHeavy: (e, pos) => this.deathHeavy(e, pos),
    };
    this.fortFx = new FortressFx(this.api, d.fortress, { // fort:
      rig: d.rig, low: b.sparks <= 768,
      reduced: () => this.flashScale < 1 || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches),
    });
    this.baseLimits.sparks = this.particles.limit;
    this.baseLimits.smoke = this.smoke.limit;
    this.baseLimits.debris = this.debris.limit;
    d.scene.add(this.ground.decals, this.ground.rings, this.smoke.mesh, this.particles.mesh, this.beams.mesh, this.debris.mesh, this.debris.wreckMesh);
    this.debris.onWreck = (x, y, z, k, dt) => {
      if (Math.random() < dt * 14 * k) this.particles.emit(PR.fire, x + (Math.random() - 0.5), y + 0.8, z + (Math.random() - 0.5), 0, 2 + Math.random() * 2, 0, 0.5, 0.8);
      if (Math.random() < dt * 8) this.smoke.emit(PR.darkSmoke, x, y + 1, z, (Math.random() - 0.5) * 0.5, 2.5, (Math.random() - 0.5) * 0.5, 2.2, 0.7);
    };
    d.turrets.onLand = (x, z) => {
      this.ground.ring(x, z, 1.5, 6, 0.4, 0xd9a066, 0.6, 0.8);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        this.smoke.emit(PR.dust, x + Math.cos(a) * 2.2, 0.4, z + Math.sin(a) * 2.2, Math.cos(a) * 6, 0.8, Math.sin(a) * 6, 0.9, 0.9);
      }
      this.addTrauma(0.06, x, z);
    };
  }

  /** Quality ladder: scale particle / debris caps relative to the preset. */
  setParticleScale(k: number): void {
    this.particles.limit = Math.max(1, Math.floor(this.baseLimits.sparks * k));
    this.smoke.limit = Math.max(1, Math.floor(this.baseLimits.smoke * k));
    this.debris.limit = Math.max(1, Math.floor(this.baseLimits.debris * k));
  }

  private flashScale = 1;

  /** Flash reduction (settings): scales the post flash and point-light flash intensity. 1 = full. */
  setFlashScale(k: number): void {
    this.flashScale = k;
    this.lights.scale = k;
  }

  /** Smoothed effects load 0..1 (brightness budget, tests and the debug overlay). */
  get fxLoad(): number { return this.load; }

  get active(): number { return this.particles.count + this.smoke.count + this.debris.active; }

  // ---------- helpers ----------
  private addTrauma(a: number, x: number, z: number): void {
    const f = this.d.rig.focus;
    this.d.trauma.add(a, Math.hypot(x - f.x, z - f.y));
  }

  private stop(ms: number, boss = false): void {
    this.d.hitstop.request({ duration: ms / 1000, boss, speed: this.d.speed() });
  }

  private postFlash(amount: number, color = 0xffffff): void {
    this.v.set(0, 0, 0);
    const c = new THREE.Color(color).multiplyScalar(amount * this.flashScale);
    this.flash.r = Math.max(this.flash.r, c.r);
    this.flash.g = Math.max(this.flash.g, c.g);
    this.flash.b = Math.max(this.flash.b, c.b);
  }

  private after(t: number, fn: () => void): void { this.timed.push({ t, fn }); }

  private enemyPos(id: number, x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return this.d.enemies.posOf(undefined, id, out, x, z);
  }

  private tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, color: number, intensity: number, speed = 220, len = 6): void {
    if (this.tracers.length > 400) this.tracers.shift();
    const dist = Math.hypot(bx - ax, by - ay, bz - az);
    const c = new THREE.Color(color).multiplyScalar(intensity);
    this.tracers.push({ ax, ay, az, bx, by, bz, len, dist, head: 0, speed, w, r: c.r, g: c.g, b: c.b });
  }

  private beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, life: number, color: number, intensity: number, soft = 0.6): void {
    if (this.beamFx.length > 300) this.beamFx.shift();
    const c = new THREE.Color(color).multiplyScalar(intensity);
    this.beamFx.push({ ax, ay, az, bx, by, bz, w, life, max: life, r: c.r, g: c.g, b: c.b, soft });
  }

  private explosion(x: number, y: number, z: number, r: number, scale: number, opts: { scorch?: boolean; color?: number; debrisColor?: number } = {}): void {
    const p = this.particles;
    const s = this.smoke;
    const fx = palettePresets(activePalette()); // cosmetic palette (P2-C), read at spawn
    // white core flash → fireball
    p.emit(PR.flash, x, y + 0.6, z, 0, 0, 0, 0.06, r * 0.9);
    p.emit(fx.fireball, x, y + 0.8, z, 0, 1.5, 0, 0.22, r * 0.75);
    const nf = Math.round(28 * scale);
    p.burst(fx.fire, nf, x, y + 0.6, z, 3, 9 * Math.sqrt(scale), 0.5, { up: 0.7, jitter: r * 0.5, sizeVar: 0.8 });
    p.burst(fx.spark, Math.round(16 * scale), x, y + 0.5, z, 10, 26, 0.45, { up: 0.6 });
    p.burst(fx.ember, Math.round(10 * scale), x, y + 0.5, z, 4, 12, 1.2, { up: 1.2 });
    s.burst(PR.smoke, Math.round(16 * scale), x, y + 0.8, z, 1, 5, 1.2, { up: 0.5, jitter: r * 0.6, lifeVar: 0.8 });
    s.burst(PR.dust, Math.round(8 * scale), x, y + 0.2, z, 4, 9, 0.9, { up: 0.05, jitter: r * 0.4 });
    this.ground.ring(x, z, r * 0.3, r * 1.6, 0.45, opts.color ?? fx.pal.ring, 1.6, 0.5 + r * 0.08);
    if (opts.scorch !== false) this.ground.scorch(x, z, r * 0.7, r * 0.7, Math.random() * 6, 0, 14, 1, 0.42);
    if (this.frameBudget.debris > 0) {
      this.debris.spawn(x, y + 0.5, z, Math.round(4 * scale), 7 * Math.sqrt(scale), opts.debrisColor ?? 0x8a6a4a, 0.3, 0.2);
      this.frameBudget.debris -= 4;
    }
    if (this.frameBudget.lights > 0) { this.lights.flash(x, y + 2.5, z, fx.pal.light, 260 * scale, 0.22, 10 + r * 3); this.frameBudget.lights--; }
  }

  // ---------- event handling ----------
  handle(events: readonly GameEvent[], s: GameState): void {
    this.turretById.clear();
    for (const t of s.turrets) this.turretById.set(t.id, t);
    const fb = this.frameBudget;
    fb.spark = 520; fb.smoke = 160; fb.debris = 120; fb.lights = 3; fb.tracers = 90;
    this.flashHits = 0;
    for (const e of events) {
      switch (e.t) {
        case 'fire': this.onFire(e, s); break;
        case 'hit': this.onHit(e); break;
        case 'shieldBreak': {
          this.d.enemies.onShieldBreak(e.id);
          const p = this.enemyPos(e.id, e.x, e.z, this.v);
          this.particles.burst(PR.shard, 24, p.x, p.y + 0.4, p.z, 8, 18, 0.55, { up: 0.5 });
          this.particles.emit(PR.flash, p.x, p.y + 0.4, p.z, 0, 0, 0, 0.08, 1.2);
          this.ground.ring(p.x, p.z, 0.5, 3.5, 0.3, 0x6ae0ff, 1.8, 0.35);
          break;
        }
        case 'explode': this.onExplode(e, s); break;
        case 'death': this.onDeath(e); break;
        case 'knockback': this.d.enemies.onKnockback(e.id, e.amount); break;
        case 'spawn': {
          // mid-lane spawns (first-run opening) burst out of the sand instead of popping in
          const en = s.enemies.find((x) => x.id === e.id);
          if (en && en.dist > 0 && fb.smoke > 0) {
            this.smoke.burst(PR.sand, 6, en.x, 0.5, en.z, 2, 5, 0.7, { up: 0.8, jitter: 0.8 });
            fb.smoke -= 6;
          }
          break;
        }
        case 'leak': {
          this.damage = 0.5;
          this.desat = 0.4;
          const gate = mapOf(s).gates[0]!;
          this.addTrauma(0.45, gate.x, gate.z);
          this.stop(70);
          this.particles.burst(PR.hotSpark, 30, gate.x - 0.5, 3, gate.z + (Math.random() - 0.5) * 6, 10, 24, 0.5, { up: 0.6 });
          this.particles.emit(PR.redPop, gate.x - 0.5, 3, gate.z, 0, 0, 0, 0.15, 2);
          this.lights.flash(gate.x - 2, 4, gate.z, 0xff3b30, 500, 0.35, 24);
          break;
        }
        case 'build': {
          const pad = s.pads[e.padId];
          if (pad) this.ground.ring(pad.x, pad.z, 0.5, 4, 0.35, 0xff8a1f, 1.5, 0.4);
          break;
        }
        case 'upgrade': {
          this.d.turrets.upgraded(e.turretId);
          const pad = s.pads[e.padId];
          if (pad) {
            this.ground.ring(pad.x, pad.z, 1, 6, 0.5, e.branch ? 0xc07bff : 0x7dffb0, 2, 0.5);
            this.ground.ring(pad.x, pad.z, 0.5, 3.5, 0.35, 0xffffff, 1.5, 0.3);
            this.particles.burst(PR.blueGlow, 24, pad.x, 1.5, pad.z, 1, 4, 0.9, { up: 2.5, jitter: 3 });
            this.lights.flash(pad.x, 4, pad.z, 0x7dffb0, 200, 0.3, 14);
          }
          break;
        }
        case 'sell': {
          const pad = s.pads[e.padId];
          if (pad) {
            this.smoke.burst(PR.dust, 14, pad.x, 0.6, pad.z, 2, 6, 0.9, { up: 0.3, jitter: 2 });
            this.particles.burst(PR.moteO, 10, pad.x, 2, pad.z, 2, 6, 1.2, { up: 1.5 });
          }
          break;
        }
        case 'turretStun': {
          const t = this.turretById.get(e.turretId);
          if (t) this.particles.burst(PR.cyanSpark, 20, t.x, 3, t.z, 6, 14, 0.4, { up: 1 });
          break;
        }
        case 'bossSurface': this.onBossSurface(e.x, e.z); break;
        case 'bossBurrow': {
          this.smoke.burst(PR.sand, 60, e.x, 1, e.z, 4, 12, 1.4, { up: 1.4, jitter: 4 });
          this.ground.ring(e.x, e.z, 2, 8, 0.6, 0xd9a066, 0.8, 1);
          this.addTrauma(0.2, e.x, e.z);
          break;
        }
        case 'cannonFire': this.onCannonFire(e.tx, e.tz); break;
        case 'orbitalCast': this.telegraph = { x: e.x, z: e.z, t: e.delay, max: e.delay }; break;
        case 'overcharge': {
          this.d.rig.fovExtra = e.on ? 2 : 0;
          if (e.on) {
            this.edge.setRGB(0.05, 0.35, 0.6);
            for (const t of s.turrets) {
              this.ground.ring(t.x, t.z, 1, 5, 0.5, 0x3ad1ff, 2, 0.4);
              this.particles.burst(PR.blueGlow, 10, t.x, 2.5, t.z, 2, 6, 0.6, { up: 1.5 });
            }
          }
          break;
        }
        case 'combo': if (e.callout) this.edge.setRGB(0.55, 0.22, 0.02); break;
        case 'waveStart': if (e.boss) this.edge.setRGB(0.6, 0.02, 0.0); break;
        case 'gameOver': this.postFlash(e.won ? 0.4 : 0.25, e.won ? 0xffe0a0 : 0xff3b30); break;
        // reserved phase-3 events → the owning entity's fx kind (fx/kinds/types.ts)
        case 'surface': ENEMY_FX[e.type]?.onEvent?.(this.api, e, s); break;
        case 'split': ENEMY_FX.splitter?.onEvent?.(this.api, e, s); break;
        case 'wallHit': ENEMY_FX.bulwark?.onEvent?.(this.api, e, s); break;
        case 'plateBreak': case 'podLaunch': ENEMY_FX.colossus?.onEvent?.(this.api, e, s); break;
        case 'mineSeed': TURRET_FX.mine?.onEvent?.(this.api, e, s); break;
        case 'mech': MECH_FX[e.k]?.(this.api, e, s); break; // MAPS2
        case 'fort': this.fortFx.onEvent(e, s); break; // fort:
        default: break;
      }
    }
  }

  private onFire(e: Extract<GameEvent, { t: 'fire' }>, s: GameState): void {
    const kind = TURRET_FX[e.type];
    if (kind?.onFire) { kind.onFire(this.api, e, s); return; }
    const tv = this.d.turrets;
    const mz = this.v2;
    const p = this.particles;
    switch (e.type) {
      case 'pulse': {
        if (!tv.fire(e.turretId, mz)) return;
        const sabot = e.branch === 'B';
        const gat = e.branch === 'A';
        const to = this.enemyPos(e.targetIds[0] ?? -1, e.tx, e.tz, this.v);
        p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.05, sabot ? 2 : gat ? 0.9 : 1.1);
        if (this.frameBudget.tracers-- > 0) {
          if (sabot) this.tracer(mz.x, mz.y, mz.z, to.x, to.y, to.z, 0.55, 0xffffff, 5, 320, 14);
          else this.tracer(mz.x, mz.y, mz.z, to.x, to.y, to.z, gat ? 0.22 : 0.27, 0xffc46b, 4, 220, 6);
        }
        if (Math.random() < (gat ? 0.35 : 0.7)) this.debris.casing(mz.x, mz.y - 0.3, mz.z, tv.yawOf(e.turretId));
        if (sabot) { this.addTrauma(0.03, e.x, e.z); this.lights.flash(mz.x, mz.y + 0.5, mz.z, 0xffe0b0, 160, 0.08, 14); }
        else if (Math.random() < 0.25) this.lights.flash(mz.x, mz.y + 0.5, mz.z, 0xffc46b, 70, 0.08, 10);
        break;
      }
      case 'mortar': {
        if (!tv.fire(e.turretId, mz)) return;
        p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.07, 2.2);
        p.burst(PR.spark, 8, mz.x, mz.y, mz.z, 6, 14, 0.25, { up: 1.5 });
        this.smoke.burst(PR.smoke, 6, mz.x, mz.y, mz.z, 1, 4, 1.0, { up: 1.2 });
        this.lights.flash(mz.x, mz.y + 0.5, mz.z, 0xffa040, 200, 0.1, 14);
        break;
      }
      case 'arc': {
        if (!tv.muzzle(e.turretId, mz)) return;
        const pts = [mz.clone()];
        for (const id of e.targetIds) pts.push(this.enemyPos(id, e.tx, e.tz, new THREE.Vector3()));
        if (this.arcs.length > 60) this.arcs.shift();
        this.arcs.push({ pts, life: 0.12, reseed: 0, jag: new Float32Array(pts.length * 24), forks: 3 });
        for (let i = 1; i < pts.length; i++) {
          if (this.frameBudget.spark <= 0) break;
          p.burst(PR.cyanSpark, 5, pts[i]!.x, pts[i]!.y, pts[i]!.z, 5, 12, 0.25);
          this.frameBudget.spark -= 5;
        }
        p.emit(PR.flash, mz.x, mz.y, mz.z, 0, 0, 0, 0.08, 0.9);
        this.lights.flash(mz.x, mz.y, mz.z, 0x7df3ff, 150, 0.12, 14);
        break;
      }
      case 'lance': {
        if (!tv.fire(e.turretId, mz)) return;
        const t = this.turretById.get(e.turretId);
        if (e.branch === 'B' && t?.level === 4) {
          // prism: thin rapid beam that heats up with the ramp
          const to = this.enemyPos(e.targetIds[0] ?? -1, e.tx, e.tz, this.v);
          const ramp = Math.min(1, (t.rampHits ?? 0) / 15);
          this.beam(mz.x, mz.y, mz.z, to.x, to.y, to.z, 0.35 + ramp * 0.35, 0.08, 0xff9a40, 3 + ramp * 4, 0.8);
          p.burst(PR.lanceSpark, 3, to.x, to.y, to.z, 4, 10, 0.2);
          p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.04, 0.9);
          break;
        }
        const ann = e.branch === 'A' && t?.level === 4;
        const ey = 1.2;
        const k = ann ? 1.8 : 1;
        this.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 1.6 * k, 0.22, 0xff6a00, 3, 1.0);
        this.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 0.5 * k, 0.22, 0xfff1c9, 8, 0.3);
        this.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 0.9 * k, 0.8, 0xff8a40, 0.5, 1.0); // heat streak
        p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.1, 2.5 * k);
        p.burst(PR.lanceSpark, 10, mz.x, mz.y, mz.z, 4, 14, 0.3);
        for (const id of e.targetIds) {
          const tp = this.enemyPos(id, e.tx, e.tz, this.v);
          p.burst(PR.lanceSpark, 10, tp.x, tp.y, tp.z, 6, 18, 0.35, { up: 0.5 });
        }
        // scorch line on the ground along the beam
        const dx = e.tx - e.x;
        const dz = e.tz - e.z;
        const len = Math.hypot(dx, dz);
        const rot = -Math.atan2(dz, dx);
        this.ground.scorch(e.x + dx * 0.55, e.z + dz * 0.55, len * 0.45, 0.6 * k, rot, 1, 10, 1.2, 0.6);
        this.addTrauma(ann ? 0.25 : 0.12, e.x, e.z);
        this.lights.flash(mz.x, mz.y + 1, mz.z, 0xff8a30, ann ? 700 : 350, 0.22, 26);
        break;
      }
      case 'flak': {
        if (!tv.fire(e.turretId, mz)) return;
        if (e.branch === 'B') {
          this.smoke.burst(PR.smoke, 6, mz.x, mz.y, mz.z, 1, 4, 0.8, { up: 0.5 });
          p.burst(PR.spark, 6, mz.x, mz.y, mz.z, 3, 8, 0.2);
        } else {
          p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.04, 0.9);
          if (Math.random() < 0.3) this.smoke.emit(PR.smoke, mz.x, mz.y, mz.z, 0, 1.5, 0, 0.6, 0.5);
        }
        break;
      }
      case 'stasis': {
        // cryo pulse
        const t = this.turretById.get(e.turretId);
        const r = t ? 11 : 11;
        this.ground.ring(e.x, e.z, 1, r, 0.6, 0x9ae8ff, 2.5, 0.8);
        this.ground.ring(e.x, e.z, 0.5, r * 0.7, 0.45, 0xffffff, 1.2, 0.4);
        p.burst(PR.blueGlow, 30, e.x, 2.5, e.z, 6, 14, 0.5, { up: 0.2 });
        for (const id of e.targetIds) {
          const tp = this.enemyPos(id, e.x, e.z, this.v);
          this.smoke.emit(PR.steam, tp.x, tp.y, tp.z, 0, 1, 0, 0.8, 1);
        }
        this.lights.flash(e.x, 4, e.z, 0x9ae8ff, 300, 0.3, 20);
        void s;
        break;
      }
    }
  }

  private flashHits = 0;
  private onHit(e: Extract<GameEvent, { t: 'hit' }>): void {
    if (e.src === 'flash' && ++this.flashHits > 40) return; // fort: the Green Flash hits up to 350 enemies in one step
    this.d.enemies.onHit(e.id, e.shield);
    this.lastHit.set(e.id, e.dmg);
    const p = this.enemyPos(e.id, e.x, e.z, this.v);
    this.numbers.add(e.id, p.x, p.y + 1.2, p.z, e.dmg, e.shield);
    if (this.frameBudget.spark <= 0) return;
    let n = 0;
    if (e.shield) { n = 4; this.particles.burst(PR.cyanSpark, n, p.x, p.y, p.z, 5, 12, 0.22); }
    else if (e.src === 'pulse') { n = 6; this.particles.burst(e.armored ? PR.hotSpark : PR.spark, n, p.x, p.y, p.z, 8, 16, 0.25, { up: 0.3 }); }
    else if (e.src === 'cannon' || e.src === 'mortar') { n = 3; this.particles.burst(PR.spark, n, p.x, p.y, p.z, 6, 14, 0.3, { up: 0.6 }); }
    else if (e.armored) { n = 3; this.particles.burst(PR.hotSpark, n, p.x, p.y, p.z, 8, 16, 0.2); }
    this.frameBudget.spark -= n;
  }

  private onExplode(e: Extract<GameEvent, { t: 'explode' }>, s: GameState): void {
    const kind = PROJECTILE_FX[e.kind as ProjectileKind];
    if (kind?.onExplode) { kind.onExplode(this.api, e, s); return; }
    const p = this.particles;
    switch (e.kind) {
      case 'mortar': {
        const quake = e.r >= 6;
        const y = groundHeight(e.x, e.z);
        this.explosion(e.x, y, e.z, e.r, quake ? 1.8 : 1);
        this.addTrauma(quake ? 0.3 : 0.18, e.x, e.z);
        if (quake) this.ground.ring(e.x, e.z, 1, e.r * 2.2, 0.7, 0xd9a066, 1.0, 1.2);
        break;
      }
      case 'bomblet': {
        const y = groundHeight(e.x, e.z);
        this.explosion(e.x, y, e.z, e.r, 0.45, { scorch: Math.random() < 0.5 });
        this.addTrauma(0.05, e.x, e.z);
        break;
      }
      case 'cannon': {
        const y = groundHeight(e.x, e.z);
        const fx = palettePresets(activePalette());
        this.explosion(e.x, y, e.z, e.r, 1.3, { color: fx.pal.cannonRing });
        this.particles.burst(fx.hot, 20, e.x, y + 0.5, e.z, 14, 30, 0.4, { up: 0.8 });
        this.addTrauma(0.15, e.x, e.z);
        if (e.kills >= 5) this.stop(45);
        break;
      }
      case 'flak':
      case 'missile': {
        let y = 1.5;
        for (const en of s.enemies) {
          if (ENEMIES[en.type].flying && Math.abs(en.x - e.x) < 3 && Math.abs(en.z - e.z) < 3) { y = FLYER_ALTITUDE[en.type] ?? 6; break; }
        }
        const big = e.kind === 'missile';
        p.emit(PR.flash, e.x, y, e.z, 0, 0, 0, 0.05, big ? 1.8 : 1.1);
        if (this.frameBudget.spark > 0) { p.burst(PR.spark, 14, e.x, y, e.z, 8, 20, 0.3); this.frameBudget.spark -= 14; }
        p.burst(PR.fire, big ? 8 : 3, e.x, y, e.z, 1, 4, 0.3);
        if (this.frameBudget.smoke > 0) { this.smoke.burst(PR.flakPuff, big ? 4 : 2, e.x, y, e.z, 0.5, 2, 0.9); this.frameBudget.smoke -= 3; }
        break;
      }
      case 'overload': {
        p.emit(PR.flash, e.x, 1, e.z, 0, 0, 0, 0.08, e.r * 0.8);
        p.burst(PR.cyanSpark, 26, e.x, 1, e.z, 8, 20, 0.45, { up: 0.6 });
        p.burst(PR.blueGlow, 10, e.x, 1, e.z, 2, 6, 0.5);
        this.ground.ring(e.x, e.z, 0.5, e.r * 1.4, 0.35, 0x7df3ff, 2.2, 0.5);
        this.ground.scorch(e.x, e.z, e.r * 0.6, e.r * 0.6, Math.random() * 6, 0, 15, 0.4, 0.6);
        this.addTrauma(0.06, e.x, e.z);
        break;
      }
      case 'orbital': {
        const y = groundHeight(e.x, e.z);
        this.telegraph = null;
        this.beam(e.x, 140, e.z, e.x, y, e.z, 2, 0.25, 0xffffff, 10, 1.2);
        this.beam(e.x, 140, e.z, e.x, y, e.z, 6, 0.35, 0xbfefff, 3, 1.0);
        p.emit(PR.column, e.x, y + 2, e.z, 0, 0, 0, 0.3, 3);
        this.explosion(e.x, y, e.z, e.r, 3.2, { color: 0xbfefff });
        p.burst(PR.hotSpark, 60, e.x, y + 1, e.z, 20, 50, 0.6, { up: 0.9 });
        this.smoke.burst(PR.darkSmoke, 30, e.x, y + 1, e.z, 2, 10, 2.2, { up: 0.6, jitter: 6 });
        this.ground.ring(e.x, e.z, 2, 14, 0.8, 0xffffff, 2.5, 1.2);
        this.ground.ring(e.x, e.z, 1, 10, 0.5, 0xbfefff, 3, 0.6);
        this.ground.scorch(e.x, e.z, 8, 8, Math.random() * 6, 0, 30, 1.5, 0.95);
        this.debris.spawn(e.x, y + 1, e.z, 40, 22, 0x8a6a4a, 0.5, 0.9, 1.2, 2.8);
        this.lights.flash(e.x, 8, e.z, 0xdff6ff, 3000, 0.5, 60);
        this.postFlash(0.35, 0xeaf6ff);
        this.chroma = Math.max(this.chroma, 0.012);
        this.addTrauma(0.8, e.x, e.z);
        this.stop(110, true);
        break;
      }
    }
  }

  private onDeath(e: Extract<GameEvent, { t: 'death' }>): void {
    const p = this.particles;
    const pos = this.enemyPos(e.id, e.x, e.z, new THREE.Vector3());
    const ok = e.overkill;
    const dm = ok ? 2 : 1;
    const sp = ok ? 1.8 : 1;
    if (ok) this.numbers.markOverkill(e.id);
    const lastDmg = this.lastHit.get(e.id) ?? 0;
    this.lastHit.delete(e.id);
    if (ok && (e.src === 'lance' || (e.src === 'pulse' && lastDmg >= 50))) this.stop(35);
    // Solite motes vacuumed to the fortress
    const motes = e.type === 'leviathan' ? 0 : SMALL[e.type] ? 1 + Math.floor(Math.random() * 2) : 3;
    for (let i = 0; i < motes; i++) {
      p.emit(Math.random() < 0.6 ? PR.moteO : PR.moteB, pos.x, pos.y + 0.5, pos.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6, 3, 1, 0.4 + Math.random() * 0.15);
    }
    const kindFx = ENEMY_FX[e.type];
    if (kindFx) {
      if (kindFx.onDeath) kindFx.onDeath(this.api, e, pos);
      else this.deathSmall(e, pos);
      return;
    }
    if (SMALL[e.type]) { this.deathSmall(e, pos); return; }
    switch (e.type) {
      case 'crawler':
      case 'gunship': this.deathHeavy(e, pos); break;
      case 'walker': {
        const yaw = this.d.enemies.yawOf(e.id);
        this.d.enemies.addCorpse('walker', pos.x, pos.z, yaw, 0.25);
        p.burst(PR.hotSpark, 20, pos.x, pos.y, pos.z, 6, 16, 0.3);
        this.after(0.25, () => {
          const y = pos.y;
          this.explosion(pos.x, y, pos.z, 6, 2.4, { debrisColor: 0x2b1d24 });
          this.debris.spawn(pos.x, y, pos.z, 60 * dm, 14 * sp, 0x3a262e, 0.55, 1, 1.1, 3);
          p.burst(PR.fire, 40, pos.x, y, pos.z, 3, 11, 0.8, { up: 0.8, jitter: 2 });
          this.smoke.burst(PR.darkSmoke, 24, pos.x, y, pos.z, 1, 6, 2.4, { up: 0.8, jitter: 3 });
          this.ground.scorch(pos.x, pos.z, 6, 6, Math.random() * 6, 0, 30, 1.4);
          this.debris.wreck(pos.x, pos.z, 8);
          this.postFlash(0.15);
          this.chroma = Math.max(this.chroma, 0.008);
          this.addTrauma(0.35, pos.x, pos.z);
          this.stop(60);
          this.lights.flash(pos.x, y + 3, pos.z, 0xffa040, 1400, 0.45, 40);
        });
        break;
      }
      case 'leviathan': {
        const segs = this.d.enemies.segPos.get(e.id)?.map((v) => v.clone()) ?? [];
        this.addTrauma(0.6, pos.x, pos.z);
        this.stop(180, true);
        this.d.hitstop.slowmo(0.25, 1.2);
        const chain = [pos.clone(), ...segs.filter((v) => v.y > -5)];
        chain.forEach((sp2, i) => {
          this.after(i * 0.09, () => {
            this.explosion(sp2.x, Math.max(0.5, sp2.y), sp2.z, 3.5, 1.1, { debrisColor: 0x3a262e });
            this.debris.spawn(sp2.x, sp2.y, sp2.z, 12, 12, 0x3a262e, 0.6, 1);
            this.addTrauma(0.15, sp2.x, sp2.z);
          });
        });
        this.after(chain.length * 0.09 + 0.1, () => {
          this.postFlash(0.5, 0xfff0d0);
          this.chroma = Math.max(this.chroma, 0.012);
          this.explosion(pos.x, 1, pos.z, 9, 4, {});
          p.burst(PR.hotSpark, 120, pos.x, 2, pos.z, 15, 45, 0.8, { up: 1 });
          p.burst(PR.fire, 80, pos.x, 2, pos.z, 4, 16, 1.0, { up: 1, jitter: 4 });
          for (let i = 0; i < 60; i++) {
            p.emit(i % 2 ? PR.moteO : PR.moteB, pos.x, 2, pos.z, (Math.random() - 0.5) * 18, 10 + Math.random() * 14, (Math.random() - 0.5) * 18, 4, 1.3, 0.7 + Math.random() * 0.8);
          }
          this.smoke.burst(PR.darkSmoke, 40, pos.x, 2, pos.z, 2, 10, 3, { up: 1, jitter: 6 });
          this.ground.scorch(pos.x, pos.z, 10, 10, 0, 0, 40, 1.5);
          this.debris.wreck(pos.x, pos.z, 12);
          this.trauma1();
          this.lights.flash(pos.x, 6, pos.z, 0xfff0d0, 4000, 0.8, 70);
        });
        break;
      }
      default: break;
    }
  }

  /** Built-in small death: chitin pop, debris, sparks (scuttler / raider / shieldbearer / flitwing). */
  private deathSmall(e: DeathEvent, pos: THREE.Vector3): void {
    const p = this.particles;
    const ok = e.overkill;
    const dm = ok ? 2 : 1;
    const sp = ok ? 1.8 : 1;
    p.emit(PR.redPop, pos.x, pos.y, pos.z, 0, 0, 0, 0.09, ok ? 1.6 : 1);
    if (this.frameBudget.debris > 0) { this.debris.spawn(pos.x, pos.y, pos.z, 10 * dm, 7 * sp, 0x4a3038, e.type === 'scuttler' ? 0.18 : 0.26, 0.9, 0.9, 1.1); this.frameBudget.debris -= 10 * dm; }
    if (this.frameBudget.spark > 0) { p.burst(PR.spark, 8, pos.x, pos.y, pos.z, 6, 14 * sp, 0.35, { up: 0.6 }); this.frameBudget.spark -= 8; }
    if (ok) {
      this.ground.ring(pos.x, pos.z, 0.3, 3, 0.25, 0xff2e4d, 1.5, 0.3);
      p.burst(PR.redPop, 4, pos.x, pos.y, pos.z, 4, 8, 0.15);
    }
    if (e.flying) this.smoke.emit(PR.darkSmoke, pos.x, pos.y, pos.z, 0, -1, 0, 1, 0.7);
    this.addTrauma(0.02, pos.x, pos.z);
  }

  /** Built-in heavy death: fireball, debris and a burning wreck (crawler / gunship). */
  private deathHeavy(e: DeathEvent, pos: THREE.Vector3): void {
    const p = this.particles;
    const dm = e.overkill ? 2 : 1;
    const sp = e.overkill ? 1.8 : 1;
    this.explosion(pos.x, pos.y - 0.5, pos.z, 3, 0.9, { scorch: !e.flying, debrisColor: 0x2b1d24 });
    this.debris.spawn(pos.x, pos.y, pos.z, 24 * dm, 9 * sp, 0x3a262e, 0.45, 1);
    p.burst(PR.fire, 18, pos.x, pos.y, pos.z, 2, 7, 0.6, { up: 0.6 });
    this.debris.wreck(pos.x, pos.z, 6);
    this.addTrauma(0.1, pos.x, pos.z);
  }

  private trauma1(): void { this.d.trauma.add(1.0, 0); }

  private onBossSurface(x: number, z: number): void {
    const s = this.smoke;
    s.burst(PR.sand, 110, x, 1, z, 6, 22, 1.8, { up: 2.2, jitter: 5, lifeVar: 0.8 });
    s.burst(PR.dust, 40, x, 0.5, z, 8, 18, 1.4, { up: 0.1, jitter: 4 });
    this.particles.burst(PR.ember, 30, x, 1, z, 6, 18, 1.2, { up: 1.5 });
    this.debris.spawn(x, 1, z, 30, 16, 0x6b4a3a, 0.7, 0, 1.5, 2.6);
    this.ground.ring(x, z, 2, 12, 0.8, 0xffd9a0, 1.6, 1.4);
    this.ground.ring(x, z, 1, 16, 1.1, 0xd9a066, 0.7, 2);
    this.ground.scorch(x, z, 6, 6, Math.random() * 6, 0, 20, 0, 0.5);
    this.addTrauma(0.6, x, z);
    this.stop(80, true);
    this.chroma = Math.max(this.chroma, 0.006);
  }

  private onCannonFire(tx: number, tz: number): void {
    const mz = this.d.fortress.muzzle(this.v2);
    const p = this.particles;
    p.emit(PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.08, 3.2);
    p.emit(PR.flash, mz.x, mz.y, mz.z, 0, 0, 0, 0.05, 2.5);
    const dx = tx - 50;
    const dz = tz;
    const dl = Math.hypot(dx, dz) || 1;
    p.burst(PR.hotSpark, 18, mz.x, mz.y, mz.z, 10, 26, 0.3, { spread: 0.6 });
    for (let i = 0; i < 10; i++) {
      this.smoke.emit(PR.smoke, mz.x, mz.y, mz.z, (dx / dl) * (3 + Math.random() * 6) + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (dz / dl) * (3 + Math.random() * 6) + (Math.random() - 0.5) * 3, 1.4, 1.2);
    }
    this.lights.flash(mz.x, mz.y + 1, mz.z, 0xffc46b, 900, 0.14, 30);
    this.addTrauma(0.08, 50, 0);
    // camera kick: push the camera away from the impact direction (the rig scales it by the shake setting)
    this.d.rig.impulse((-dx / dl) * 9, 2, (-dz / dl) * 9);
    this.cannonRecoil = 1;
  }

  private cannonRecoil = 0;

  // ---------- per frame ----------
  update(dt: number, s: GameState, time: number): void {
    // timed callbacks
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i]!;
      t.t -= dt;
      if (t.t <= 0) { this.timed.splice(i, 1); t.fn(); }
    }
    // cannon barrel recoil
    if (this.cannonRecoil > 0) this.cannonRecoil = Math.max(0, this.cannonRecoil - dt / 0.35);
    this.d.fortress.gunBarrel.position.z = 0.6 - 1.1 * this.cannonRecoil * this.cannonRecoil;
    this.fortFx.update(s, dt, time); // fort:
    // projectile trails
    const p = this.particles;
    const trail = palettePresets(activePalette()).trail;
    for (const pr of s.projectiles) {
      const y = projectileHeight(pr);
      const kindTrail = PROJECTILE_FX[pr.kind]?.trail;
      if (kindTrail) kindTrail(this.api, pr, y);
      else if (pr.kind === 'cannon') {
        p.emit(trail, pr.x, y, pr.z, 0, 0, 0, 0.18, 0.7);
        if (Math.random() < 0.6) this.smoke.emit(PR.smoke, pr.x, y, pr.z, 0, 0.5, 0, 0.8, 0.5);
      } else if (pr.kind === 'mortar') {
        p.emit(PR.ember, pr.x, y, pr.z, 0, 0, 0, 0.35, 2.5);
        if (Math.random() < 0.35) this.smoke.emit(PR.smoke, pr.x, y, pr.z, 0, 0.3, 0, 0.6, 0.35);
      } else if (pr.kind === 'missile') {
        p.emit(PR.fire, pr.x, y, pr.z, 0, 0, 0, 0.12, 0.35);
        if (Math.random() < 0.7) this.smoke.emit(PR.steam, pr.x, y, pr.z, 0, 0.2, 0, 0.7, 0.45);
      } else if (pr.kind === 'bomblet') {
        if (Math.random() < 0.5) p.emit(PR.ember, pr.x, y, pr.z, 0, 0, 0, 0.25, 1.8);
      } else if (Math.random() < 0.3) {
        p.emit(PR.ember, pr.x, y, pr.z, 0, 0, 0, 0.12, 1.4);
      }
    }
    // burrowed leviathan plumes
    for (const b of this.d.enemies.burrowed) {
      if (Math.random() < dt * 40) this.smoke.emit(PR.sand, b.x + (Math.random() - 0.5) * 3, 0.5, b.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 5 + b.near * 6, (Math.random() - 0.5) * 3, 1.0, 0.9);
      if (Math.random() < dt * 12) this.smoke.emit(PR.dust, b.x, 0.3, b.z, (Math.random() - 0.5) * 5, 0.5, (Math.random() - 0.5) * 5, 1.2, 1);
    }
    // stunned turrets crackle; overcharged turrets shed blue glow
    this.stunSpark -= dt;
    const oc = s.abilities.overcharge.activeT > 0;
    if (this.stunSpark <= 0) {
      this.stunSpark = 0.08;
      for (const t of s.turrets) {
        if (t.stunT > 0 && Math.random() < 0.6) p.burst(PR.cyanSpark, 3, t.x + (Math.random() - 0.5) * 2, 2.5 + Math.random() * 1.5, t.z + (Math.random() - 0.5) * 2, 3, 8, 0.25, { up: 1 });
        else if (oc && t.type !== 'stasis' && Math.random() < 0.4) p.emit(PR.blueGlow, t.x + (Math.random() - 0.5) * 2, 2, t.z + (Math.random() - 0.5) * 2, 0, 3, 0, 0.6, 0.8);
      }
    }
    // orbital telegraph: ring closing over the delay + flicker from the sky
    const tg = this.telegraph;
    if (tg) {
      tg.t -= dt;
      if (tg.t <= -0.2) this.telegraph = null;
    }

    // ---- beams (immediate mode) ----
    const bm = this.beams;
    bm.begin();
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]!;
      t.head += t.speed * dt;
      const tail = t.head - t.len;
      if (tail >= t.dist) { this.tracers.splice(i, 1); continue; }
      const h = Math.min(t.head, t.dist) / t.dist;
      const tl = Math.max(0, tail) / t.dist;
      bm.seg(
        t.ax + (t.bx - t.ax) * tl, t.ay + (t.by - t.ay) * tl, t.az + (t.bz - t.az) * tl,
        t.ax + (t.bx - t.ax) * h, t.ay + (t.by - t.ay) * h, t.az + (t.bz - t.az) * h,
        t.w, t.r, t.g, t.b, 1, 0.9,
      );
    }
    for (let i = this.beamFx.length - 1; i >= 0; i--) {
      const b = this.beamFx[i]!;
      b.life -= dt;
      if (b.life <= 0) { this.beamFx.splice(i, 1); continue; }
      const k = b.life / b.max;
      bm.seg(b.ax, b.ay, b.az, b.bx, b.by, b.bz, b.w * (0.6 + 0.4 * k), b.r, b.g, b.b, k * k, b.soft);
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]!;
      a.life -= dt;
      if (a.life <= 0) { this.arcs.splice(i, 1); continue; }
      a.reseed -= dt;
      if (a.reseed <= 0) {
        a.reseed = 0.03;
        for (let j = 0; j < a.jag.length; j++) a.jag[j] = Math.random() * 2 - 1;
      }
      this.drawArc(a);
    }
    if (tg && tg.t > 0) {
      const k = 1 - tg.t / tg.max;
      const y = groundHeight(tg.x, tg.z);
      const r = orbitalRadius(s) * (2.2 - 1.2 * k);
      this.ground.ring(tg.x, tg.z, r, r, 0.02, 0xbfefff, 1.2 + k * 2, 0.35);
      const flick = Math.random() < 0.5 ? 1 : 0.4;
      bm.seg(tg.x, 140, tg.z, tg.x, y, tg.z, 0.25 + k * 0.6, 2 * flick, 4 * flick, 6 * flick, 0.5 + k * 0.5, 0.5);
    }
    bm.end();

    // ---- pools ----
    p.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    this.ground.update(dt);
    this.lights.update(dt);
    this.numbers.update(dt);

    // ---- post uniforms ----
    const decay = Math.exp(-8 * dt);
    this.flash.multiplyScalar(decay);
    this.chroma *= decay;
    this.damage = Math.max(0, this.damage - dt / 0.6 * 0.5);
    this.desat = Math.max(0, this.desat - dt / 0.3 * 0.4);
    this.edge.multiplyScalar(Math.exp(-3 * dt));
    // ---- brightness budget ----
    const target = fxLoad(p.count + this.beams.count * 2);
    this.load += (target - this.load) * Math.min(1, dt * (target > this.load ? 4 : 1.2));
    const reduced = this.flashScale < 1;
    const gain = (1 - LOAD_DIM * this.load) * (reduced ? REDUCED_GAIN : 1);
    p.gain = gain;
    this.beams.gain = gain;
    // per-enemy hit flashes: the flash setting, and the same budget (a packed column under fire stays readable)
    this.d.enemies.flashScale = this.flashScale * (1 - LOAD_DIM * this.load);
    const post = this.d.post;
    if (post) {
      post.uLoad.value = Math.min(1, this.load + (reduced ? REDUCED_LOAD : 0));
      post.uTime.value = time;
      post.uFlash.value.copy(this.flash);
      // chromatic aberration and the edge glow are flashes: reduced with the flash setting
      post.uChroma.value = this.budget.chroma ? this.chroma * this.flashScale : 0;
      post.uDamage.value = this.damage;
      post.uDesat.value = this.desat;
      post.uEdgeGlow.value.copy(this.edge).multiplyScalar(this.flashScale);
    }
  }

  private drawArc(a: Arc): void {
    const bm = this.beams;
    const segsPer = 6;
    let ji = 0;
    const col = [0.7, 2.4, 3.0];
    for (let i = 1; i < a.pts.length; i++) {
      const A = a.pts[i - 1]!;
      const B = a.pts[i]!;
      const len = A.distanceTo(B);
      const amp = Math.min(1.4, len * 0.12);
      let px = A.x, py = A.y, pz = A.z;
      for (let k = 1; k <= segsPer; k++) {
        const f = k / segsPer;
        const end = k === segsPer;
        const jx = end ? 0 : (a.jag[ji++ % a.jag.length]!) * amp;
        const jy = end ? 0 : (a.jag[ji++ % a.jag.length]!) * amp;
        const jz = end ? 0 : (a.jag[ji++ % a.jag.length]!) * amp;
        const nx = A.x + (B.x - A.x) * f + jx;
        const ny = A.y + (B.y - A.y) * f + jy;
        const nz = A.z + (B.z - A.z) * f + jz;
        bm.seg(px, py, pz, nx, ny, nz, 0.35, col[0]!, col[1]!, col[2]!, 1, 1.0);
        // forks
        if (k <= a.forks && !end && ji % 2 === 0) {
          const fx = nx + (a.jag[(ji + 3) % a.jag.length]!) * amp * 1.5;
          const fy = ny + (a.jag[(ji + 5) % a.jag.length]!) * amp;
          const fz = nz + (a.jag[(ji + 7) % a.jag.length]!) * amp * 1.5;
          bm.seg(nx, ny, nz, fx, fy, fz, 0.18, col[0]! * 0.6, col[1]! * 0.6, col[2]! * 0.6, 1, 0.8);
        }
        px = nx; py = ny; pz = nz;
      }
    }
  }

  clear(): void {
    this.particles.clear();
    this.smoke.clear();
    this.debris.clear();
    this.ground.clear();
    this.lights.clear();
    this.numbers.clear();
    this.tracers.length = 0;
    this.beamFx.length = 0;
    this.arcs.length = 0;
    this.timed.length = 0;
    this.telegraph = null;
    this.fortFx.clear(); // fort:
    this.lastHit.clear();
    this.d.rig.fovExtra = 0;
  }
}

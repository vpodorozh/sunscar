// Per-entity visual fx contracts (PHASE3 §P3-0). Juice (fx/juice.ts) consults these registries FIRST for phase-3
// ids; the phase-1 entities keep their built-in branches in juice.ts (packages never edit juice.ts).
// Reserved sim events are routed here by juice.ts: surface → ENEMY_FX[type], split → splitter, wallHit → bulwark,
// plateBreak / podLaunch → colossus, mineSeed → TURRET_FX.mine.
import type * as THREE from 'three';
import type { GameEvent, GameState, Projectile, Turret } from '../../sim/types';
import type { EnemyViews } from '../../render/enemyViews';
import type { TurretViews } from '../../render/turretViews';
import type { Debris } from '../debris';
import type { GroundFx } from '../ground';
import type { HitStop } from '../hitstop';
import type { LightPool } from '../lights';
import type { Particles, Preset } from '../particles';

export type FireEvent = Extract<GameEvent, { t: 'fire' }>;
export type DeathEvent = Extract<GameEvent, { t: 'death' }>;
export type ExplodeEvent = Extract<GameEvent, { t: 'explode' }>;

/** The slice of Juice a kind handler may use (same helpers the built-in branches use). */
export interface FxApi {
  readonly particles: Particles;
  readonly smoke: Particles;
  readonly debris: Debris;
  readonly ground: GroundFx;
  readonly lights: LightPool;
  readonly hitstop: HitStop;
  readonly turrets: TurretViews;
  readonly enemies: EnemyViews;
  /** Shared particle presets (spark, hotSpark, cyanSpark, fire, smoke, sand, dust, …). */
  readonly PR: Readonly<Record<string, Preset>>;
  /** Per-frame budgets (decrement what you spend; skip optional work at 0). */
  readonly budget: { spark: number; smoke: number; debris: number; lights: number; tracers: number };
  turretById(id: number): Turret | undefined;
  enemyPos(id: number, x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, color: number, intensity: number, speed?: number, len?: number): void;
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, life: number, color: number, intensity: number, soft?: number): void;
  explosion(x: number, y: number, z: number, r: number, scale: number, opts?: { scorch?: boolean; color?: number; debrisColor?: number }): void;
  addTrauma(amount: number, x: number, z: number): void;
  /** Camera kick (world-space impulse, scaled by the shake setting), like the Bastion Cannon's recoil. */
  kick(x: number, y: number, z: number): void;
  /** Hit-stop request (ms). */
  stop(ms: number, boss?: boolean): void;
  postFlash(amount: number, color?: number): void;
  chroma(amount: number): void;
  after(seconds: number, fn: () => void): void;
  /** The built-in death styles (small chitin pop / heavy wreck) for reuse. */
  deathSmall(e: DeathEvent, pos: THREE.Vector3): void;
  deathHeavy(e: DeathEvent, pos: THREE.Vector3): void;
}

export interface TurretFx {
  onFire?(api: FxApi, e: FireEvent, s: GameState): void;
  /** Reserved events of this turret (mineSeed). */
  onEvent?(api: FxApi, e: GameEvent, s: GameState): void;
}

export interface EnemyFx {
  /** Death style; absent = deathSmall. */
  onDeath?(api: FxApi, e: DeathEvent, pos: THREE.Vector3): void;
  /** Reserved events of this enemy (surface, split, wallHit, plateBreak, podLaunch). */
  onEvent?(api: FxApi, e: GameEvent, s: GameState): void;
}

export interface ProjectileFx {
  onExplode?(api: FxApi, e: ExplodeEvent, s: GameState): void;
  /** Per-frame trail at visual height y. */
  trail?(api: FxApi, pr: Projectile, y: number): void;
}

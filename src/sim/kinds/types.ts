// Behaviour contracts of the per-entity registries (PHASE3 §P3-0, OVERVIEW C-7). Pure sim: no DOM, randomness only via rand(s).
// Call sites (the ONLY places these run; packages never add new ones except P3-D's `// mods:` sites):
//   TurretKind.aura      step 4 applyAuras (sim/turrets.ts), after per-step enemy aura flags reset, skipped while stunned
//   TurretKind.fire      step 6 updateTurrets, when the cooldown is up and findTarget found a target
//   TurretKind.onIdle    step 6 updateTurrets, every step without a target (after idleT += dt)
//   EnemyHooks.onSpawn   spawnEnemy (sim/enemies.ts), after the enemy is pushed and positioned
//   EnemyHooks.onStep    step 5 moveEnemies, after movement for enemies that did not leak
//   EnemyHooks.rangeAura effectiveRange (sim/turrets.ts): a turret within radius of a live enemy gets range × mult
//   EnemyHooks.interceptDamage applyDamage (sim/damage.ts), for every hit on ANOTHER enemy, before shields
//   EnemyHooks.onDeath   step 9 processDeaths (sim/step.ts), after the death event, before removal
//   ProjectileKind.update / detonate  step 7 updateProjectiles (sim/projectiles.ts)
//   BossBehavior.update  step 3 updateBosses (sim/boss.ts); onHit in applyDamage (boss targets, before shields)
import type { DamageOpts } from '../damage';
import type { Enemy, GameState, Projectile, Turret, TurretLevelStats } from '../types';

export interface TurretKind {
  /** Fire at `target` (cooldown handled by the caller). Absent = the turret never targets (aura-only). */
  fire?(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void;
  /** Aura pass (Stasis slow / resonance / cryo pulse). */
  aura?(s: GameState, t: Turret, st: TurretLevelStats, range: number, dt: number): void;
  /** No target this step (Mine Layer seeding). `t.idleT` already includes dt. */
  onIdle?(s: GameState, t: Turret, st: TurretLevelStats, range: number, dt: number): void;
}

export interface EnemyHooks {
  onSpawn?(s: GameState, e: Enemy): void;
  /** After movement (step 5). Burrower: clear `e.burrowed` past its surfacing distance. */
  onStep?(s: GameState, e: Enemy, dt: number): void;
  /**
   * Called on each live enemy that has this hook (`self`) for every hit on another enemy (`target`). Returns the
   * damage that gets through (≤ dmg). `hit.falloff !== undefined && hit.falloff !== 1` or `hit.splash` marks splash.
   */
  interceptDamage?(s: GameState, self: Enemy, target: Enemy, dmg: number, hit: DamageOpts): number;
  /** Turrets within `radius` of this enemy get range × `mult` (the smallest mult wins). */
  rangeAura?: { radius: number; mult: number };
  /** Before removal (step 9). Splitter: spawn children with spawnEnemy(s, type, e.lane, e.wave, 1, e.dist). */
  onDeath?(s: GameState, e: Enemy): void;
}

export interface ProjectileKindDef {
  /** Move / arm the projectile; return true when it detonates this step. Absent = defaultMotion (homing or lob). */
  update?(s: GameState, p: Projectile, dt: number): boolean;
  /** Apply the effect; return the kill count for the `explode` event (radius = stats.splash ?? 0). */
  detonate(s: GameState, p: Projectile): number;
}

export interface BossBehavior {
  update(s: GameState, e: Enemy, dt: number): void;
  /** Damage reaching the boss (after air/resonance/falloff, before shields); return what gets through. */
  onHit?(s: GameState, e: Enemy, dmg: number, hit: DamageOpts): number;
  /** Force a burrowed boss to surface now (Mine Layer Tremor Charge). Returns true when it surfaced. */
  forceSurface?(s: GameState, e: Enemy): boolean;
}

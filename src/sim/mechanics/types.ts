// Map mechanic contract (MAPS2 §1.2). A mechanic keeps its state as plain serialisable data in GameState.mech and acts
// through four pure hooks. No randomness: none of the mechanics reads the sim rng.
import type { CompiledMap } from '../map';
import type { Enemy, GameState, MechanicDef, MechState, Result } from '../types';

export interface MechanicKind<D extends MechanicDef = MechanicDef> {
  create(s: GameState, def: D, map: CompiledMap): MechState;
  /** Step 1b: timers, polling of s.wave / s.stats.wavesCleared, turret stuns, rebuild padDmg / padRange / fork. */
  update(s: GameState, def: D, dt: number): void;
  /** Step 4b, after applyAuras: lane slow zones. Writes e.slow = 1 - (1 - e.slow) * (1 - k). */
  auras?(s: GameState, def: D): void;
  /** Player / bot action `id` (mapAction command). */
  action?(s: GameState, def: D, id: number): Result;
  /**
   * CAMPAIGN §4.3: step 9, once per dead enemy, after its bounty was paid and ENEMY_HOOKS onDeath ran (before it is
   * removed). `bounty` = the kill bounty just paid (combo bonus included). Kill credit: e.lastHitBy / e.killSrc.
   */
  death?(s: GameState, def: D, e: Enemy, bounty: number): void;
}

/** Combine a slow `k` into an enemy's per-step slow (stacks multiplicatively with Stasis). */
export function addSlow(e: { slow: number }, k: number): void {
  e.slow = 1 - (1 - e.slow) * (1 - k);
}

/** Replace `arr` only when some value moved by more than `eps` (snapshots and serialisation stay stable). */
export function changed(prev: number[] | undefined, next: number[], eps = 0): boolean {
  if (!prev || prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) if (Math.abs(prev[i]! - next[i]!) > eps) return true;
  return false;
}

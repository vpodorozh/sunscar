// Mutators → RunMods and wave transforms (PHASE2 §B.2). P2-A: identity stubs. P2-B fills the bodies from
// sim/data/mutators.ts; signatures are fixed.
import type { GameState, MutatorId, RunMods, WaveDef } from './types';

/** Apply each mutator in the given order. Unknown ids are ignored. */
export function applyMutators(m: RunMods, mutators: readonly MutatorId[]): void {
  void m; void mutators;
}

/**
 * Per-wave transform (airRaid, extraBoss). Called by waveDefFor(s, w) in waves.ts for every wave the sim starts and
 * every wave the UI previews. Must be pure: never mutate `def` (it may be a shared table entry), never consume
 * s.rngState (derive randomness from mixSeed(s.seed, w)), same (def, mods, seed, w) → equal result. Return `def`
 * itself when nothing changes.
 */
export function transformWave(def: WaveDef, s: GameState, w: number): WaveDef {
  void s; void w;
  return def;
}

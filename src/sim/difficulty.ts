// Length and difficulty → RunMods (PHASE2 §B.2). P2-A: identity stubs. P2-B fills the bodies from
// sim/data/modes.ts; signatures and call order (buildMods) are fixed.
import type { DifficultyId, LengthId, RunMods } from './types';

/** undefined = 'siege' (identity). */
export function applyLength(m: RunMods, length: LengthId | undefined): void {
  void m; void length;
}

/** undefined = 'veteran' (identity). */
export function applyDifficulty(m: RunMods, difficulty: DifficultyId | undefined): void {
  void m; void difficulty;
}

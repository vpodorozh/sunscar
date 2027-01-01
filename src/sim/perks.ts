// Perks → RunMods (PHASE2 §C.2). P2-A: identity stub. P2-C fills the body from sim/data/perks.ts; the signature
// is fixed. buildMods skips this on Scorched.
import type { PerkId, RunMods } from './types';

/** Apply each equipped perk once (duplicates ignored). Unknown ids are ignored. */
export function applyPerks(m: RunMods, perks: readonly PerkId[]): void {
  void m; void perks;
}

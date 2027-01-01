// Unlock gate (PHASE2 §B.3 / §C.2). P2-A stub: everything unlocked. OWNER P2-C (replaces the body with the arsenal
// ledger: mutators locked except swarm/blackout, cosmetics, phase-3 content). Callers: P2-B select strip (mutator
// toggles), P2-C arsenal. Keep the signature.
import type { Profile } from './profile';

/** Is an unlockable id (mutator id, perk id, cosmetic palette id, phase-3 content id) available to the player? */
export function isUnlocked(id: string, profile?: Profile): boolean {
  void id; void profile;
  return true;
}

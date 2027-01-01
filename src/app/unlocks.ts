// Unlock gate (PHASE2 §B.3 / §C.2). Reads the Arsenal ledger (`arsenal` slice, P2-C): mutators are locked except
// swarm / blackout until bought, perks until bought, cosmetic palettes except 'default' until bought. Ids with no
// unlock entry (e.g. maps and turrets before phase 3 adds theirs) are available. Callers: P2-B select strip
// (mutator toggles), P2-C arsenal. Keep the signature.
import { unlockedIn } from './arsenal';
import type { Profile } from './profile';
import { arsenalSlice, type ArsenalData } from './slices/arsenal';

const EMPTY: Readonly<ArsenalData> = { cores: 0, earned: 0, perks: [], equipped: [], slots: 1, unlocked: [], palette: 'default' };

/** Is an unlockable id (mutator id, perk id, cosmetic palette id, phase-3 content id) available to the player? */
export function isUnlocked(id: string, profile?: Profile): boolean {
  return unlockedIn(profile ? arsenalSlice(profile).get() : EMPTY, id);
}

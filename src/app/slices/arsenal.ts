// `arsenal` slice (OVERVIEW C-3) — OWNER P2-C (ledger, purchases, equip, migrations). grantCores is installed here by
// P2-A so P2-D can pay daily Cores before P2-C merges; P2-C may move the body into src/app/arsenal.ts and re-export.
import type { AppBus, CoresReason } from '../bus';
import type { Profile } from '../profile';
import type { PerkId } from '../../sim/types';
import { sharedSlice } from './define';
import { sanitizeArsenal } from './sanitize';

export interface ArsenalData {
  /** Spendable Cores. */
  cores: number;
  /** Lifetime Cores earned (never decreases; feats / stats). */
  earned: number;
  /** Perks bought. */
  perks: PerkId[];
  /** Equipped perks (≤ slots), in slot order. */
  equipped: PerkId[];
  /** Perk slots owned: 1 (free), 2, 3. */
  slots: number;
  /** Other unlockables bought or granted (mutator ids, cosmetic palette ids, phase-3 content ids). */
  unlocked: string[];
  /** Active cosmetic palette id ('default' = phase-1 look). */
  palette: string;
}

export const ARSENAL_VERSION = 1;

export const arsenalSlice = sharedSlice<ArsenalData>({
  key: 'arsenal',
  version: ARSENAL_VERSION,
  defaults: () => ({ cores: 0, earned: 0, perks: [], equipped: [], slots: 1, unlocked: [], palette: 'default' }),
  sanitize: (v) => sanitizeArsenal(v),
});

/**
 * Add (delta > 0) or spend (delta < 0) Cores; emits `cores_changed`. Returns false (and changes nothing) when a spend
 * exceeds the balance or delta is not an integer.
 */
export function grantCores(profile: Profile, bus: AppBus, delta: number, reason: CoresReason): boolean {
  if (!Number.isInteger(delta) || delta === 0) return false;
  const slice = arsenalSlice(profile);
  if (slice.get().cores + delta < 0) return false;
  slice.update((d) => {
    d.cores += delta;
    if (delta > 0) d.earned += delta;
  });
  bus.emit({ e: 'cores_changed', delta, total: slice.get().cores, reason });
  return true;
}

// Perks → RunMods (PHASE2 §C.2). Data in sim/data/perks.ts. buildMods skips this on Scorched.
import { PERK_SLOT_CAP, PERKS } from './data/perks';
import { PERK_IDS } from './ids';
import type { PerkId, RunMods } from './types';

/**
 * Apply each equipped perk once (duplicates ignored), in PERK_IDS order (so equal sets give equal mods), at most
 * PERK_SLOT_CAP of them (the first ones in PERK_IDS order). Unknown ids are ignored.
 */
export function applyPerks(m: RunMods, perks: readonly PerkId[]): void {
  if (!perks.length) return;
  const want = new Set<string>(perks);
  let applied = 0;
  for (const id of PERK_IDS) {
    if (applied >= PERK_SLOT_CAP) break;
    if (!want.has(id)) continue;
    const p = PERKS[id];
    const cur = m[p.field] as number;
    (m[p.field] as number) = p.op === 'mul' ? cur * p.value : cur + p.value;
    applied++;
  }
}

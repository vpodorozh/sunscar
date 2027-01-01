// Localised labels for sim ids, shared by the replay card and the rivals board.
import { MUTATORS } from '../sim/data/mutators';
import { PERKS } from '../sim/data/perks';
import type { DifficultyId, LengthId, MutatorId, PerkId } from '../sim/types';
import { t, td, upper } from './i18n';

/** "SIEGE · VETERAN · SWARM · PERKS VEINS". Ids must already be validated (they come from links and the profile). */
export function runLabel(length: LengthId, difficulty: DifficultyId, mutators: readonly MutatorId[], perks: readonly PerkId[]): string {
  const parts = [t(`length.${length}`), t(`difficulty.${difficulty}`)];
  if (mutators.length) parts.push(mutators.map((m) => td(`mutator.${m}`, MUTATORS[m]?.name ?? upper(m))).join(' '));
  if (perks.length) parts.push(t('replay.perks', { list: perks.map((p) => td(`perk.${p}.name`, PERKS[p]?.name ?? upper(p))).join(' ') }));
  return parts.join(' · ');
}

// Localised labels for sim ids, shared by the replay card and the rivals board.
import { MUTATORS } from '../sim/data/mutators';
import { getMap } from '../sim/map';
import { genCode } from '../sim/mapgen';
import { PERKS } from '../sim/data/perks';
import type { DifficultyId, LengthId, MapId, MutatorId, PerkId } from '../sim/types';
import { t, td, upper } from './i18n';

/** "SIEGE · VETERAN · SWARM · PERKS VEINS". Ids must already be validated (they come from links and the profile). */
export function runLabel(length: LengthId, difficulty: DifficultyId, mutators: readonly MutatorId[], perks: readonly PerkId[]): string {
  const parts = [t(`length.${length}`), t(`difficulty.${difficulty}`)];
  if (mutators.length) parts.push(mutators.map((m) => td(`mutator.${m}`, MUTATORS[m]?.name ?? upper(m))).join(' '));
  if (perks.length) parts.push(t('replay.perks', { list: perks.map((p) => td(`perk.${p}.name`, PERKS[p]?.name ?? upper(p))).join(' ') }));
  return parts.join(' · ');
}

/**
 * Localised map name. Generated maps (P4-F, id 'gen') are "UNCHARTED 3F9A" with a seed, or the bare group label
 * ("UNCHARTED") without one; the sim's English `MapDef.name` is only the fallback for ids not catalogued yet.
 */
export function mapName(id: MapId, seed?: number, short = false): string {
  if (id === 'gen') return seed === undefined ? t(short ? 'map.gen.short' : 'map.gen') : t('map.gen.code', { code: genCode(seed) });
  const def = getMap(id);
  return td(short ? `map.${id}.short` : `map.${id}`, short ? def.name.replace(/^THE\s+/, '') : def.name);
}

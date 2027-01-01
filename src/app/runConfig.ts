// Run options of the select strip (PHASE2 §B.3). Pure: no DOM, no profile access.
// Precedence per field: URL (?map / ?len / ?diff / ?mut) > remembered `lastRun` slice > DEFAULT_LAST_RUN.
import {
  MUTATOR_IDS, isDifficultyId, isLengthId, isMapId, isMutatorId, type MutatorId,
} from '../sim/ids';
import { isMapRegistered } from '../sim/map';
import type { GameConfig } from '../sim/types';
import type { Params } from './params';
import { DEFAULT_LAST_RUN, type LastRunData } from './slices/lastRun';

export type RunParams = Pick<Params, 'map' | 'length' | 'difficulty' | 'mutators'>;

/** Known ids only, de-duplicated, MUTATOR_IDS order, filtered by `allowed`. */
export function cleanMutators(v: unknown, allowed: (id: MutatorId) => boolean = () => true): MutatorId[] {
  if (!Array.isArray(v)) return [];
  const set = new Set(v.filter(isMutatorId));
  return MUTATOR_IDS.filter((id) => set.has(id) && allowed(id));
}

/**
 * Options for the next run. Invalid remembered values fall back to the default; an unregistered map falls back to
 * 'scar'. URL mutators replace the remembered list when any are given. `allowed` is the unlock gate (mutators, and
 * since P3-0 phase-3 maps: a locked map resolves to 'scar').
 */
export function resolveRunOptions(
  params: RunParams,
  lastRun: Partial<LastRunData> | null | undefined,
  allowed: (id: string) => boolean = () => true,
): LastRunData {
  const last = (lastRun ?? {}) as Record<string, unknown>;
  const pickMap = params.map ?? (isMapId(last.map) ? last.map : DEFAULT_LAST_RUN.map);
  return {
    // P3-0: a remembered map that is locked falls back too; an explicit ?map= (links, tests) ignores the lock
    map: isMapRegistered(pickMap) && (params.map !== null || allowed(pickMap)) ? pickMap : 'scar',
    length: params.length ?? (isLengthId(last.length) ? last.length : DEFAULT_LAST_RUN.length),
    difficulty: params.difficulty ?? (isDifficultyId(last.difficulty) ? last.difficulty : DEFAULT_LAST_RUN.difficulty),
    mutators: cleanMutators(params.mutators.length ? params.mutators : last.mutators, allowed),
  };
}

/** GameConfig patch for the `'modes'` config layer. */
export function toConfigPatch(o: LastRunData): Partial<GameConfig> {
  return { map: o.map, length: o.length, difficulty: o.difficulty, mutators: [...o.mutators] };
}

export function sameOptions(a: LastRunData, b: LastRunData): boolean {
  return a.map === b.map && a.length === b.length && a.difficulty === b.difficulty
    && a.mutators.length === b.mutators.length && a.mutators.every((m, i) => b.mutators[i] === m);
}

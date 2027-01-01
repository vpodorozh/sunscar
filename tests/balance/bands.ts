// Balance bands v2 (PHASE3 §F.2) as data, keyed `map:length:difficulty`. The ONLY place band numbers live (OVERVIEW §3:
// no balance numbers in tests). Percentages are of the cell's own RunMods.startCore / finalWave, so one row shape
// holds for every difficulty. P3-F tunes data files until every registered cell is inside its band; a cell may get
// an explicit override below (with the reason in a comment) instead of changing the defaults.
import { DIFFICULTY_IDS, LENGTH_IDS, MAP_IDS, type DifficultyId, type LengthId, type MapId } from '../../src/sim/ids';

export type CellKey = `${MapId}:${LengthId}:${DifficultyId}`;

export interface Band {
  /** Greedy-bot wins required out of SEEDS.length (null = no minimum). */
  minWins: number | null;
  /** Greedy-bot losses required (null = no minimum). */
  minLosses: number | null;
  /** Winning runs: core left as a fraction of startCore, inclusive [lo, hi]; lo may be an absolute 1-core floor. */
  winCoreFrac: [number, number] | null;
  /** Lost runs: defeat wave as a fraction of finalWave, inclusive [lo, hi]. */
  lossWaveFrac: [number, number] | null;
  /** Build-only bot (no upgrades) must lose every seed. */
  buildOnlyLosesAll: boolean;
}

/** Full-matrix seeds (npm run balance). */
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Fast subset in `npm test` (tests/unit/balance.test.ts): seeds 1–3, Veteran, every available map. */
export const FAST_SEEDS = [1, 2, 3];

const BY_DIFFICULTY: Record<DifficultyId, Omit<Band, 'buildOnlyLosesAll'>> = {
  recruit: { minWins: 10, minLosses: null, winCoreFrac: [0.6, 1], lossWaveFrac: null },
  veteran: { minWins: 6, minLosses: null, winCoreFrac: [0, 0.8], lossWaveFrac: null },
  scorched: { minWins: null, minLosses: 8, winCoreFrac: null, lossWaveFrac: [0.6, 0.95] },
};

/**
 * Skirmish Scorched may fall ON the final wave (P3-F). Skirmish and Siege play the same waves 1–10, so "Skirmish
 * Scorched falls in waves 6–9" and "Siege Scorched falls in waves 12–19" cannot both hold for one wave table. Skirmish
 * instead ends on a boss made tougher by its length (LENGTHS.skirmish.bossHpMult), and a Scorched core does not survive
 * that boss's leak: the bot reaches the finale and loses it, which is the Skirmish Scorched experience we want.
 */
const SKIRMISH_SCORCHED: Partial<Band> = { lossWaveFrac: [0.6, 1] };

/** Per-cell overrides, each with its reason. */
export const OVERRIDES: Partial<Record<CellKey, Partial<Band>>> = {
  'scar:skirmish:scorched': SKIRMISH_SCORCHED,
  'glasspan:skirmish:scorched': SKIRMISH_SCORCHED,
  'twinmaw:skirmish:scorched': SKIRMISH_SCORCHED,
};

export const cellKey = (map: MapId, length: LengthId, difficulty: DifficultyId): CellKey => `${map}:${length}:${difficulty}`;

export function bandFor(map: MapId, length: LengthId, difficulty: DifficultyId): Band {
  const base: Band = { ...BY_DIFFICULTY[difficulty], buildOnlyLosesAll: length === 'siege' && difficulty === 'veteran' };
  return { ...base, ...OVERRIDES[cellKey(map, length, difficulty)] };
}

/** Every band cell (registered or not), for documentation / the matrix runner. */
export const ALL_CELLS: CellKey[] = MAP_IDS.flatMap((m) => LENGTH_IDS.flatMap((l) => DIFFICULTY_IDS.map((d) => cellKey(m, l, d))));

/** A winning core inside the band: at least 1 core and at most hi × startCore (lo × startCore when lo > 0). */
export function coreInBand(core: number, startCore: number, frac: [number, number]): boolean {
  return core >= Math.max(1, frac[0] * startCore) && core <= frac[1] * startCore;
}

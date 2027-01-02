// Balance bands v2 (PHASE3 §F.2) as data, keyed `map:length:difficulty`. The ONLY place band numbers live (OVERVIEW §3:
// no balance numbers in tests). Percentages are of the cell's own RunMods.startCore / finalWave, so one row shape
// holds for every difficulty. P3-F tunes data files until every registered cell is inside its band; a cell may get
// an explicit override below (with the reason in a comment) instead of changing the defaults.
import type { BotOptions } from '../../src/sim/bot';
import { DIFFICULTY_IDS, LENGTH_IDS, MAP_IDS, type DifficultyId, type LengthId, type MapId, type MissionId } from '../../src/sim/ids';
import { genAttempt, generateMap, validateMap } from '../../src/sim/mapgen';
import type { GameConfig, GameState } from '../../src/sim/types';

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
  // MAPS2: same reason as the phase-3 maps (shared waves 1–10 between Skirmish and Siege)
  'mirage:skirmish:scorched': SKIRMISH_SCORCHED,
  'wadi:skirmish:scorched': SKIRMISH_SCORCHED,
  'nightbloom:skirmish:scorched': SKIRMISH_SCORCHED,
  // ── CAMPAIGN C ── (same reason: shared waves 1–10 between Skirmish and Siege)
  'mirror:skirmish:scorched': SKIRMISH_SCORCHED,
  'terraces:skirmish:scorched': SKIRMISH_SCORCHED,
  // ── end CAMPAIGN C ──
  // CAMPAIGN D: same reason (Veinfall plays Twin Maw's shared waves 1–10)
  'veinfall:skirmish:scorched': SKIRMISH_SCORCHED,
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

// ---- P4-F generated maps ----

/** Seeds a generated map is judged on (the fast subset: validation runs offline over many candidate maps). */
export const GEN_BOT_SEEDS = FAST_SEEDS;

type RunBot = (c: GameConfig, maxSeconds?: number, opts?: BotOptions) => GameState;

/**
 * Why a generated map seed is NOT fair (empty = publishable). Geometry first (validateMap, no fallback layout), then the
 * bands of the handcrafted maps, on the fast seeds: Siege Veteran greedy wins at least 2 of 3 with core inside the
 * Veteran band, the build-only bot loses it, Siege Scorched falls inside the Scorched wave band, Skirmish Recruit is
 * won with the Recruit core band.
 * Judged with `fortress: 'off'` (FORTRESS §8): GEN_SEEDS are append-only and were published against the pre-fortress
 * reference bot; generated maps saturate early, so the surplus fortress lifts Veteran cores above the band (11 of 47
 * published seeds end at Core 17–20). The verdict judges the map layout, not the late-run Oasite sink.
 */
export function genVerdict(mapSeed: number, runBotRaw: RunBot): string[] {
  const runBot: RunBot = (c, max, opts) => runBotRaw(c, max, { fortress: 'off', ...opts });
  const why: string[] = [];
  const def = generateMap(mapSeed);
  if (genAttempt(mapSeed) < 0) why.push('fallback layout');
  why.push(...validateMap(def).map((v) => `geometry: ${v}`));
  if (why.length) return why;
  const map = 'gen' as const;
  const vet = bandFor(map, 'siege', 'veteran');
  const runs = GEN_BOT_SEEDS.map((seed) => runBot({ seed, map, mapSeed, length: 'siege', difficulty: 'veteran' }));
  const won = runs.filter((s) => s.phase === 'won');
  if (won.length < 2) why.push(`veteran wins ${won.length}`);
  if (vet.winCoreFrac) for (const s of won) if (!coreInBand(s.coreHp, s.mods.startCore, vet.winCoreFrac)) why.push(`veteran core ${s.coreHp}`);
  if (why.length) return why;
  const seed = GEN_BOT_SEEDS[0]!;
  const build = runBot({ seed, map, mapSeed, length: 'siege', difficulty: 'veteran' }, 3600, { upgrades: false });
  if (build.phase === 'won') why.push('build-only won');
  const sc = runBot({ seed, map, mapSeed, length: 'siege', difficulty: 'scorched' });
  const [lo, hi] = bandFor(map, 'siege', 'scorched').lossWaveFrac ?? [0, 1];
  if (sc.phase === 'won') why.push('scorched won');
  else if (sc.wave < Math.ceil(lo * sc.mods.finalWave) || sc.wave > Math.floor(hi * sc.mods.finalWave)) why.push(`scorched fell w${sc.wave}`);
  const rec = runBot({ seed, map, mapSeed, length: 'skirmish', difficulty: 'recruit' });
  const rb = bandFor(map, 'skirmish', 'recruit').winCoreFrac;
  if (rec.phase !== 'won') why.push('recruit lost');
  else if (rb && !coreInBand(rec.coreHp, rec.mods.startCore, rb)) why.push(`recruit core ${rec.coreHp}`);
  return why;
}

// ---- Fortress Works (docs/tech/FORTRESS.md §8) ----

export const FORTRESS = {
  /** Seeds of the fortress bands. */
  seeds: [1, 2, 3, 4, 5],
  /** Handcrafted maps whose Siege wins are continued into endless. */
  maps: ['scar', 'glasspan', 'twinmaw', 'mirage', 'wadi', 'nightbloom'] as MapId[],
  /** Siege wins continued into endless must fall inside [lo, hi] waves. */
  endlessFall: { veteran: [24, 42], recruit: [28, 46] } as Partial<Record<DifficultyId, [number, number]>>,
  /** Solite banked when such a run falls. */
  bankAtFall: 10_000,
  /** `rush` Siege Veteran: wins ≤ greedy wins + this; no rush win ends above winCoreFrac × startCore. */
  rushExtraWins: 1,
  rushWinCoreFrac: 0.8,
  /** Glasspan Siege Veteran (acceptance 3): bank at every wave clear after `afterWave` stays under `max`. */
  glasspanBank: { afterWave: 14, max: 4000 },
} as const;

// ── CAMPAIGN D: mission bands (docs/tech/CAMPAIGN.md §7.1) ──

/** Bands of one mission tier over the shipped seed and `seed + 1 … seed + 9` (counts of 10). */
export interface MissionBand {
  /** Wins (1 star or more) at least. */
  minWins: number;
  /** Runs with both goals (3 stars): at least `min3` (null = none), at most `max3` (null = none). */
  min3: number | null;
  max3: number | null;
  /** Each goal alone is met on [lo, hi] of the ten runs. */
  goal: [number, number];
}

/** Seeds of a mission: the shipped seed first, then the next nine. */
export const MISSION_SEED_COUNT = 10;

const EASY: MissionBand = { minWins: 10, min3: 5, max3: null, goal: [7, 10] };
const MID: MissionBand = { minWins: 8, min3: null, max3: 4, goal: [2, 6] };
const HARD: MissionBand = { minWins: 7, min3: null, max3: 3, goal: [1, 5] };
const FINALE: MissionBand = { minWins: 5, min3: null, max3: 2, goal: [1, 4] };

export const MISSION_BANDS: Record<MissionId, MissionBand> = {
  m01: EASY, m02: EASY,
  m03: MID, m04: MID, m05: MID,
  s01: HARD, m06: HARD, m07: HARD, m08: HARD,
  m09: FINALE,
};

/** From this mission on (campaign order), the build-only bot (no upgrades) loses the shipped seed. */
export const MISSION_BUILD_ONLY_FROM: MissionId = 'm05';

/** Veinfall (CAMPAIGN §7.2) Siege Veteran target and mechanic-impact checks (tests/balance/maps3-d.test.ts), seeds 1–10. */
export const VEINFALL_BAND = {
  /** Greedy-bot wins of 10. */
  wins: [6, 8] as [number, number],
  /** Median core of the winning runs (of 20). */
  medianCore: [5, 9] as [number, number],
  /** With the vein mechanic removed the bot wins at most this many. */
  offWins: 3,
  /** Bonus Solite paid by the veins, mean per run. */
  paid: [1800, 3000] as [number, number],
  /** At the end of a run no vein has more than this fraction of its reserve left (mean over runs of the fullest vein). */
  leftFrac: 0.5,
};

// ── end CAMPAIGN D ──

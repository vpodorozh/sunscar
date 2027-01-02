// Daily Strike rotation (PHASE2 §D.2, roadmap 2.6): UTC date → run config, identical for every player. Pure: no DOM,
// no clock (callers pass `now`), integer-only date math.
import { mulberry32 } from '../sim/rng';
import type { GameConfig, LengthId, MapId, MutatorId } from '../sim/types';
import { OP_RULES, type OpRuleId } from '../sim/data/operations';
import { GEN_SEEDS } from '../sim/data/maps/genSeeds';
import { MUTATOR_IDS } from '../sim/ids';
import { validDay } from './params';
import { fnv1a } from './profile';

export interface DailyEpoch {
  /** First UTC day this epoch covers. */
  from: string;
  maps: readonly MapId[];
  lengths: readonly LengthId[];
  mutatorPool: readonly MutatorId[];
}

/**
 * APPEND-ONLY: a published day must never change. New maps or mutators go into a new epoch with a later `from`; the
 * lists here are literals on purpose (deriving them from MUTATOR_IDS would reshuffle past days).
 */
export const DAILY_EPOCHS: readonly DailyEpoch[] = [
  {
    from: '2027-01-01',
    maps: ['scar'],
    lengths: ['skirmish'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
  },
  {
    // phase 3 (P3-A): Glasspan and Twin Maw join the rotation; same lengths and mutator pool
    from: '2027-01-02',
    maps: ['scar', 'glasspan', 'twinmaw'],
    lengths: ['skirmish'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
  },
  {
    // MAPS2 §6: Mirage Hollow, Drowned Wadi and Nightbloom join the rotation; same lengths and mutator pool
    from: '2027-01-05',
    maps: ['scar', 'glasspan', 'twinmaw', 'mirage', 'wadi', 'nightbloom'],
    lengths: ['skirmish'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
  },
];

export const DAY_MS = 86_400_000;

/** Days since 1970-01-01 of a civil date (proleptic Gregorian). */
function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
}

function civilFromDays(z: number): string {
  const s = z + 719_468;
  const era = Math.floor(s / 146_097);
  const doe = s - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function epochDays(day: string): number {
  if (!validDay(day)) throw new Error(`invalid day '${day}'`);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return daysFromCivil(y, m, d);
}

const EPOCH_0 = daysFromCivil(2027, 1, 1);

/** Days since 2027-01-01 (negative before it). */
export function dayIndex(day: string): number {
  return epochDays(day) - EPOCH_0;
}

/** Inverse of dayIndex. */
export function dayOfIndex(index: number): string {
  return civilFromDays(index + EPOCH_0);
}

export function todayUTC(now: number): string {
  return civilFromDays(Math.floor(now / DAY_MS));
}

export function msToNextDay(now: number): number {
  return DAY_MS - (((now % DAY_MS) + DAY_MS) % DAY_MS);
}

/** The run everybody plays on `day`. */
export function dailyConfig(day: string): GameConfig {
  const index = dayIndex(day);
  let epoch = DAILY_EPOCHS[0]!;
  for (const e of DAILY_EPOCHS) if (dayIndex(e.from) <= index) epoch = e;
  const seed = parseInt(fnv1a(`daily:${day}`), 16) | 0;
  const rand = mulberry32(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const map = pick(epoch.maps);
  const length = pick(epoch.lengths);
  const first = pick(epoch.mutatorPool);
  const second = pick(epoch.mutatorPool.filter((m) => m !== first));
  const mutators = MUTATOR_IDS.filter((m) => m === first || m === second);
  return { seed, map, length, difficulty: 'veteran', mutators, perks: [], daily: index };
}

// ---- Weekly Operations (PHASE4 §P4-D) ----

export interface OperationEpoch {
  /** First ISO week ('YYYY-Www') this epoch covers. */
  from: string;
  maps: readonly MapId[];
  lengths: readonly LengthId[];
  rules: readonly OpRuleId[];
  mutatorPool: readonly MutatorId[];
  /**
   * P4-F "Uncharted" weeks: when `maps` picks 'gen', the map seed is drawn from the first `genPool` entries of
   * GEN_SEEDS (a literal count, so appending validated seeds never reshuffles a published week).
   */
  genPool?: number;
}

/** GEN_SEEDS entries the first Uncharted epoch draws from (literal: see OperationEpoch.genPool). */
const GEN_POOL_0 = 24;

/** APPEND-ONLY, like DAILY_EPOCHS: a published week must never change. Literal lists on purpose. */
export const OPERATION_EPOCHS: readonly OperationEpoch[] = [
  {
    from: '2026-W53',
    maps: ['scar', 'glasspan', 'twinmaw'],
    lengths: ['skirmish', 'siege'],
    rules: ['horde', 'biggun', 'stormfront', 'rush', 'titan', 'longshot', 'skyfire', 'lean'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
  },
  {
    // P4-F Shifting Sands: about every other week is an Uncharted operation on a generated, bot-validated map
    from: '2027-W02',
    maps: ['gen', 'scar', 'gen', 'glasspan', 'gen', 'twinmaw'],
    lengths: ['skirmish', 'siege'],
    rules: ['horde', 'biggun', 'stormfront', 'rush', 'titan', 'longshot', 'skyfire', 'lean'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
    genPool: GEN_POOL_0,
  },
  {
    // MAPS2 §6: the three mechanic maps join the operation rotation
    from: '2027-W03',
    maps: ['gen', 'scar', 'mirage', 'gen', 'glasspan', 'wadi', 'gen', 'twinmaw', 'nightbloom'],
    lengths: ['skirmish', 'siege'],
    rules: ['horde', 'biggun', 'stormfront', 'rush', 'titan', 'longshot', 'skyfire', 'lean'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
    genPool: GEN_POOL_0,
  },
  {
    // CAMPAIGN §3.5 (1.3.0): the three reward maps join the rotation for everyone (operations ignore locks), four
    // weeks after the deploy week (2026-W53)
    from: '2027-W04',
    maps: ['gen', 'scar', 'mirage', 'mirror', 'gen', 'glasspan', 'wadi', 'terraces', 'gen', 'twinmaw', 'nightbloom', 'veinfall'],
    lengths: ['skirmish', 'siege'],
    rules: ['horde', 'biggun', 'stormfront', 'rush', 'titan', 'longshot', 'skyfire', 'lean'],
    mutatorPool: ['swarm', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock'],
    genPool: GEN_POOL_0,
  },
];

/** Monday of week index 0 (2026-W53) is 2026-12-28. */
const OP_MONDAY_0 = -4;

/** ISO weekday of a day index: Monday 1 … Sunday 7 (day 0, 2027-01-01, is a Friday). */
const isoWeekday = (index: number): number => ((((index + 4) % 7) + 7) % 7) + 1;

/** ISO-8601 week of a UTC day: 'YYYY-Www' (the year is the one holding the week's Thursday). */
export function isoWeek(day: string): string {
  const index = dayIndex(day);
  const thursday = index - isoWeekday(index) + 4;
  const year = dayOfIndex(thursday).slice(0, 4);
  const week = Math.floor((thursday - dayIndex(`${year}-01-01`)) / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Weeks since 2026-W53 of a UTC day (negative before it). */
export function weekIndexOfDay(day: string): number {
  return Math.floor((dayIndex(day) - OP_MONDAY_0) / 7);
}

export function weekOfIndex(index: number): string {
  return isoWeek(dayOfIndex(OP_MONDAY_0 + index * 7));
}

export function weekIndex(week: string): number {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  // January 4th is always in week 1
  const index = m ? weekIndexOfDay(`${m[1]}-01-04`) + Number(m[2]) - 1 : Number.NaN;
  if (!m || weekOfIndex(index) !== week) throw new Error(`invalid week '${week}'`);
  return index;
}

/** Calendar month 'YYYY-MM' that owns a week: the month of its Thursday. */
export function weekMonth(week: string): string {
  return dayOfIndex(OP_MONDAY_0 + weekIndex(week) * 7 + 3).slice(0, 7);
}

/** Every published week of a month, oldest first. */
export function monthWeeks(month: string): string[] {
  const first = weekIndexOfDay(`${month}-01`);
  const out: string[] = [];
  for (let i = Math.max(0, first); i <= first + 5; i++) {
    const w = weekOfIndex(i);
    if (weekMonth(w) === month) out.push(w);
  }
  return out;
}

export function msToNextWeek(now: number): number {
  return msToNextDay(now) + (7 - isoWeekday(dayIndex(todayUTC(now)))) * DAY_MS;
}

/** The operation everybody plays in `week`; `difficulty` is the card's default (the player may pick Scorched). */
export function weeklyOperation(week: string): GameConfig {
  const index = weekIndex(week);
  let epoch = OPERATION_EPOCHS[0]!;
  for (const e of OPERATION_EPOCHS) if (weekIndex(e.from) <= index) epoch = e;
  const seed = parseInt(fnv1a(`op:${week}`), 16) | 0;
  const rand = mulberry32(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const map = pick(epoch.maps);
  const length = pick(epoch.lengths);
  const rule = pick(epoch.rules);
  const mutator = pick(epoch.mutatorPool.filter((m) => !OP_RULES[rule].excludes.includes(m)));
  const op: GameConfig = { seed, map, length, difficulty: 'veteran', mutators: [mutator], perks: [], operation: index, rule };
  if (map === 'gen') op.mapSeed = GEN_SEEDS[Math.floor(rand() * Math.min(epoch.genPool ?? 1, GEN_SEEDS.length))]!;
  return op;
}

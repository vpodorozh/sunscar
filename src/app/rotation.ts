// Daily Strike rotation (PHASE2 §D.2, roadmap 2.6): UTC date → run config, identical for every player. Pure: no DOM,
// no clock (callers pass `now`), integer-only date math.
import { mulberry32 } from '../sim/rng';
import type { GameConfig, LengthId, MapId, MutatorId } from '../sim/types';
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

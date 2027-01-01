// Shape validation for stored / imported profile slices (security: profile data reaches the DOM and the economy).
// Each sanitizer takes `unknown` and returns a well-typed value: wrong types are dropped, numbers are finite and
// clamped, enums are checked against the known id lists, day keys are real calendar days. Never throws.
import { DIFFICULTY_IDS, MAP_IDS, isDifficultyId, isLengthId, isMapId, isPerkId, LENGTH_IDS, MUTATOR_IDS } from '../../sim/ids';
import { GRADES } from '../../sim/data/score';
import { PALETTE_IDS } from '../../render/palette';
import { validDay } from '../params';
import type { ArsenalData } from './arsenal';
import type { DailyData, DailyEntry } from './daily';
import type { FeatsData } from './feats';
import { DEFAULT_LAST_RUN, type LastRunData } from './lastRun';
import type { MedalsData } from './medals';
import type { Medal, MedalCell } from '../bus';

export const MAX_INT = 2_000_000_000;
const ID_RE = /^[a-z0-9_-]{1,32}$/;
const CODE_RE = /^[A-Za-z0-9_-]{0,64}$/;

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Finite integer clamped to [min, max]; anything else → fallback. */
export function int(v: unknown, fallback: number, min = 0, max = MAX_INT): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function isGrade(v: unknown): v is (typeof GRADES)[number] {
  return typeof v === 'string' && (GRADES as readonly string[]).includes(v);
}

const dayOrNull = (v: unknown): string | null => (typeof v === 'string' ? validDay(v) : null);
const uniq = <T>(a: T[]): T[] => [...new Set(a)];

export function sanitizeArsenal(v: unknown): ArsenalData {
  const o = isObj(v) ? v : {};
  const perks = uniq((Array.isArray(o.perks) ? o.perks : []).filter(isPerkId));
  const slots = int(o.slots, 1, 1, 3);
  const equipped = uniq((Array.isArray(o.equipped) ? o.equipped : []).filter(isPerkId)).filter((p) => perks.includes(p)).slice(0, slots);
  const unlocked = uniq((Array.isArray(o.unlocked) ? o.unlocked : []).filter((x): x is string => typeof x === 'string' && ID_RE.test(x)));
  const palette = typeof o.palette === 'string' && (PALETTE_IDS as readonly string[]).includes(o.palette) ? o.palette : 'default';
  const cores = int(o.cores, 0);
  return { cores, earned: Math.max(cores, int(o.earned, 0)), perks, equipped, slots, unlocked, palette };
}

export function sanitizeDaily(v: unknown): DailyData {
  const o = isObj(v) ? v : {};
  const history: Record<string, DailyEntry> = {};
  if (isObj(o.history)) {
    for (const [day, e] of Object.entries(o.history)) {
      if (validDay(day) === null || !isObj(e) || typeof e.score !== 'number' || !Number.isFinite(e.score)) continue;
      history[day] = {
        score: int(e.score, 0),
        grade: isGrade(e.grade) ? e.grade : 'D',
        scored: e.scored === true,
        code: typeof e.code === 'string' && CODE_RE.test(e.code) ? e.code : '',
      };
    }
  }
  const streak = int(o.streak, 0, 0, 100_000);
  return { history, streak, best: Math.max(streak, int(o.best, 0, 0, 100_000)), lastScored: dayOrNull(o.lastScored), graceUsed: dayOrNull(o.graceUsed) };
}

export function sanitizeFeats(v: unknown): FeatsData {
  const o = isObj(v) ? v : {};
  const rec = (x: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (isObj(x)) for (const [k, n] of Object.entries(x)) if (ID_RE.test(k) && typeof n === 'number' && Number.isFinite(n)) out[k] = int(n, 0);
    return out;
  };
  return { unlocked: rec(o.unlocked), progress: rec(o.progress) };
}

export function sanitizeLastRun(v: unknown): LastRunData {
  const o = isObj(v) ? v : {};
  return {
    map: isMapId(o.map) ? o.map : DEFAULT_LAST_RUN.map,
    length: isLengthId(o.length) ? o.length : DEFAULT_LAST_RUN.length,
    difficulty: isDifficultyId(o.difficulty) ? o.difficulty : DEFAULT_LAST_RUN.difficulty,
    mutators: MUTATOR_IDS.filter((id) => Array.isArray(o.mutators) && o.mutators.includes(id)),
  };
}

const CELLS = new Set<string>(MAP_IDS.flatMap((m) => LENGTH_IDS.flatMap((l) => DIFFICULTY_IDS.map((d) => `${m}:${l}:${d}`))));

export function sanitizeMedals(v: unknown): MedalsData {
  const o = isObj(v) ? v : {};
  const cells: Partial<Record<MedalCell, Medal>> = {};
  if (isObj(o.cells)) for (const [k, m] of Object.entries(o.cells)) if (CELLS.has(k) && (m === 'win' || m === 'flawless')) cells[k as MedalCell] = m;
  return { cells };
}


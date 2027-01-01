// `rivals` slice (OVERVIEW C-3) — OWNER P4-C. Verified results from friends' replay links, per daily and per map.
// Only VERIFIED replays are stored; watching one never writes here. Entries carry no free text (no names), so nothing
// user-typed ever reaches the DOM from this slice; every field is validated on load and import.
import { MAP_IDS, MUTATOR_IDS, PERK_IDS, isDifficultyId, isLengthId, isMutatorId, type DifficultyId, type LengthId, type MapId, type MutatorId, type PerkId } from '../../sim/ids';
import { sharedSlice } from './define';
import { int, isGrade, isObj } from './sanitize';

export interface RivalEntry {
  /** replayCode.replayId of the link text (de-duplication). */
  id: string;
  /** `daily:<dayIndex>`, `op:<weekIndex>` (Weekly Operation) or `map:<mapId>`. */
  key: string;
  map: MapId;
  length: LengthId;
  difficulty: DifficultyId;
  mutators: MutatorId[];
  /** Arsenal perks the rival ran with (always [] for dailies). */
  perks: PerkId[];
  score: number;
  grade: string;
  wave: number;
  won: boolean;
  /** Wall-clock ms when the link was verified on this device. */
  at: number;
  /** `?c=` run code of the rival's run (BEAT IT from the board). */
  code: string;
}

export interface RivalsData { entries: RivalEntry[] }

export const RIVALS_VERSION = 1;
export const RIVALS_CAP = 50;

const ID_RE = /^[0-9a-f]{8}$/;
const CODE_RE = /^[A-Za-z0-9_-]{4,64}$/;
const KEY_RE = new RegExp(`^(?:daily:\\d{1,6}|op:\\d{1,6}|map:(?:${MAP_IDS.join('|')}))$`);
const MAX_AT = 8.64e15;
/** Same bound the replay codec applies to daily / operation indices. */
const MAX_PERIOD_INDEX = 100_000;

export const rivalKey = (map: MapId, daily: number | undefined, operation?: number): string =>
  (daily !== undefined ? `daily:${daily}` : operation !== undefined ? `op:${operation}` : `map:${map}`);

export function sanitizeRival(v: unknown): RivalEntry | null {
  if (!isObj(v)) return null;
  if (typeof v.id !== 'string' || !ID_RE.test(v.id)) return null;
  if (typeof v.key !== 'string' || !KEY_RE.test(v.key)) return null;
  { const m = /^(?:daily|op):(\d+)$/.exec(v.key); if (m && Number(m[1]) > MAX_PERIOD_INDEX) return null; }
  if (typeof v.map !== 'string' || !(MAP_IDS as readonly string[]).includes(v.map)) return null;
  if (!isLengthId(v.length) || !isDifficultyId(v.difficulty)) return null;
  if (typeof v.score !== 'number' || !Number.isFinite(v.score)) return null;
  return {
    id: v.id,
    key: v.key,
    map: v.map as MapId,
    length: v.length,
    difficulty: v.difficulty,
    mutators: MUTATOR_IDS.filter((m) => Array.isArray(v.mutators) && v.mutators.includes(m) && isMutatorId(m)),
    perks: v.key.startsWith('daily:') || v.key.startsWith('op:') ? [] : PERK_IDS.filter((p) => Array.isArray(v.perks) && v.perks.includes(p)),
    score: int(v.score, 0),
    grade: isGrade(v.grade) ? v.grade : 'D',
    wave: int(v.wave, 0, 0, 100_000),
    won: v.won === true,
    at: int(v.at, 0, 0, MAX_AT),
    code: typeof v.code === 'string' && CODE_RE.test(v.code) ? v.code : '',
  };
}

export function sanitizeRivals(v: unknown): RivalsData {
  const o = isObj(v) ? v : {};
  const seen = new Set<string>();
  const entries: RivalEntry[] = [];
  for (const e of Array.isArray(o.entries) ? o.entries.slice(0, RIVALS_CAP * 2) : []) {
    const r = sanitizeRival(e);
    if (!r || seen.has(r.id)) continue;
    seen.add(r.id);
    entries.push(r);
  }
  return { entries: capRivals(entries) };
}

/** Newest first, at most RIVALS_CAP. */
export function capRivals(entries: RivalEntry[]): RivalEntry[] {
  return [...entries].sort((a, b) => b.at - a.at).slice(0, RIVALS_CAP);
}

/** Add (or refresh) one verified result. Pure. */
export function addRival(d: RivalsData, e: RivalEntry): RivalsData {
  return { entries: capRivals([e, ...d.entries.filter((x) => x.id !== e.id)]) };
}

/** Entries grouped by key, each group best score first; groups ordered by their newest entry. */
export function groupRivals(d: RivalsData): { key: string; entries: RivalEntry[] }[] {
  const groups = new Map<string, RivalEntry[]>();
  for (const e of d.entries) (groups.get(e.key) ?? groups.set(e.key, []).get(e.key)!).push(e);
  return [...groups.entries()].map(([key, entries]) => ({ key, entries: [...entries].sort((a, b) => b.score - a.score) }));
}

export const rivalsSlice = sharedSlice<RivalsData>({
  key: 'rivals',
  version: RIVALS_VERSION,
  defaults: () => ({ entries: [] }),
  sanitize: (v) => sanitizeRivals(v),
});

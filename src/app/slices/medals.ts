// `medals` slice (OVERVIEW C-3) — OWNER P2-B (award logic, migrations). Readers: P2-C (MEDALS tab, first-medal
// Cores). Shape and key format are the phase-2 contract; P2-B may add fields (bump version + migrate here).
import type { Medal, MedalCell } from '../bus';
import type { GameConfig } from '../../sim/types';
import { sharedSlice } from './define';
import { sanitizeMedals } from './sanitize';

export interface MedalsData {
  /** Best medal per `${map}:${length}:${difficulty}` cell; absent = none. 'flawless' > 'win'. */
  cells: Partial<Record<MedalCell, Medal>>;
}

export const MEDALS_VERSION = 1;

export const medalsSlice = sharedSlice<MedalsData>({
  key: 'medals',
  version: MEDALS_VERSION,
  defaults: () => ({ cells: {} }),
  sanitize: (v) => sanitizeMedals(v),
});

export function medalCell(map: string, length: string, difficulty: string): MedalCell {
  return `${map}:${length}:${difficulty}` as MedalCell;
}

/** Rank for upgrade-only comparison: none 0 < win 1 < flawless 2 (unknown stored values count as none). */
export function medalRank(m: unknown): number {
  return m === 'flawless' ? 2 : m === 'win' ? 1 : 0;
}

/**
 * Medals are for clean, comparable runs only: no mutators, no god mode, no debug start wave / money, not a daily,
 * not a campaign mission (CAMPAIGN §1.5).
 */
export function medalEligible(c: Readonly<GameConfig>): boolean {
  return !(c.mutators?.length) && !c.god && c.startWave === undefined && c.startMoney === undefined && c.daily === undefined
    && c.mission === undefined;
}

/** The cell and medal a finished run earns (null: lost or not eligible). Flawless = no leaks. */
export function runMedal(c: Readonly<GameConfig>, won: boolean, leaks: number): { cell: MedalCell; medal: Medal } | null {
  if (!won || !medalEligible(c)) return null;
  return { cell: medalCell(c.map ?? 'scar', c.length ?? 'siege', c.difficulty ?? 'veteran'), medal: leaks === 0 ? 'flawless' : 'win' };
}

/** Upgrade-only merge: the medal to store, or null when the cell does not improve. */
export function improvedMedal(prev: unknown, next: Medal): Medal | null {
  return medalRank(next) > medalRank(prev) ? next : null;
}

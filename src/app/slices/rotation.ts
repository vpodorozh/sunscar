// `rotation` slice (PHASE4 §P4-D): weekly Operation medals. A stored medal also marks that week + difficulty as paid.
import { weekIndex } from '../rotation';
import type { Medal } from '../bus';
import { sharedSlice } from './define';
import { isObj } from './sanitize';

export const OP_DIFFICULTIES = ['veteran', 'scorched'] as const;
export type OpDifficulty = (typeof OP_DIFFICULTIES)[number];
export type OpMedals = Partial<Record<OpDifficulty, Medal>>;

export interface RotationData {
  /** Keyed by ISO week 'YYYY-Www'. */
  medals: Record<string, OpMedals>;
}

export const ROTATION_VERSION = 1;

const isWeek = (w: string): boolean => {
  try { return weekIndex(w) >= 0; } catch { return false; }
};

export function sanitizeRotation(v: unknown): RotationData {
  const medals: Record<string, OpMedals> = {};
  if (isObj(v) && isObj(v.medals)) {
    for (const [week, e] of Object.entries(v.medals)) {
      if (!isWeek(week) || !isObj(e)) continue;
      const out: OpMedals = {};
      for (const d of OP_DIFFICULTIES) if (e[d] === 'win' || e[d] === 'flawless') out[d] = e[d] as Medal;
      if (Object.keys(out).length) medals[week] = out;
    }
  }
  return { medals };
}

export const rotationSlice = sharedSlice<RotationData>({
  key: 'rotation',
  version: ROTATION_VERSION,
  defaults: () => ({ medals: {} }),
  sanitize: sanitizeRotation,
});

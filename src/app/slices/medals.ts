// `medals` slice (OVERVIEW C-3) — OWNER P2-B (award logic, migrations). Readers: P2-C (MEDALS tab, first-medal
// Cores). Shape and key format are the phase-2 contract; P2-B may add fields (bump version + migrate here).
import type { Medal, MedalCell } from '../bus';
import { sharedSlice } from './define';

export interface MedalsData {
  /** Best medal per `${map}:${length}:${difficulty}` cell; absent = none. 'flawless' > 'win'. */
  cells: Partial<Record<MedalCell, Medal>>;
}

export const MEDALS_VERSION = 1;

export const medalsSlice = sharedSlice<MedalsData>({
  key: 'medals',
  version: MEDALS_VERSION,
  defaults: () => ({ cells: {} }),
});

export function medalCell(map: string, length: string, difficulty: string): MedalCell {
  return `${map}:${length}:${difficulty}` as MedalCell;
}

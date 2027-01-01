// Map registry (PHASE2 §A.2). Adding a map = one new file in this folder + one line below (phase 3, OVERVIEW C-7).
// Ids come from the append-only MAP_IDS list in sim/ids.ts; unregistered ids resolve to The Scar (mapOf).
import type { MapDef, MapId } from '../../types';
import { GLASSPAN } from './glasspan';
import { SCAR } from './scar';
import { TWINMAW } from './twinmaw';

export const DEFAULT_MAP: MapId = 'scar';

export const MAPS: Partial<Record<MapId, MapDef>> = {
  scar: SCAR,
  glasspan: GLASSPAN,
  twinmaw: TWINMAW,
};

export { GLASSPAN, SCAR, TWINMAW };

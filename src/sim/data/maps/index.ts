// Map registry (PHASE2 §A.2). Adding a map = one new file in this folder + one line below (phase 3, OVERVIEW C-7).
// Ids come from the append-only MAP_IDS list in sim/ids.ts; unregistered ids resolve to The Scar (mapOf).
// 'gen' (P4-F) has no static MapDef: sim/map.ts builds it from GameConfig.mapSeed with sim/mapgen.ts.
import type { MapDef, MapId } from '../../types';
import { GEN_SEEDS } from './genSeeds';
import { GLASSPAN } from './glasspan';
import { SCAR } from './scar';
import { TWINMAW } from './twinmaw';

export const DEFAULT_MAP: MapId = 'scar';

export const MAPS: Partial<Record<MapId, MapDef>> = {
  scar: SCAR,
  glasspan: GLASSPAN,
  twinmaw: TWINMAW,
};

/** Generated maps (P4-F): the id, and the seed a 'gen' run without `mapSeed` plays (first validated seed). */
export const GEN_MAP: MapId = 'gen';
export const DEFAULT_GEN_SEED: number = GEN_SEEDS[0]!;

export { GEN_SEEDS, GLASSPAN, SCAR, TWINMAW };

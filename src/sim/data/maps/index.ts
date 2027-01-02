// Map registry (PHASE2 §A.2). Adding a map = one new file in this folder + one line below (phase 3, OVERVIEW C-7).
// Ids come from the append-only MAP_IDS list in sim/ids.ts; unregistered ids resolve to The Scar (mapOf).
// 'gen' (P4-F) has no static MapDef: sim/map.ts builds it from GameConfig.mapSeed with sim/mapgen.ts.
import type { MapDef, MapId } from '../../types';
import { GEN_SEEDS } from './genSeeds';
import { GLASSPAN } from './glasspan';
import { MIRAGE } from './mirage';
import { MIRROR } from './mirror';
import { NIGHTBLOOM } from './nightbloom';
import { SCAR } from './scar';
import { TERRACES } from './terraces';
import { TWINMAW } from './twinmaw';
import { VEINFALL } from './veinfall';
import { WADI } from './wadi';

export const DEFAULT_MAP: MapId = 'scar';

export const MAPS: Partial<Record<MapId, MapDef>> = {
  scar: SCAR,
  mirage: MIRAGE, // MAPS2: strip order = registry order (scar, mirage, glasspan, twinmaw, wadi, nightbloom)
  glasspan: GLASSPAN,
  twinmaw: TWINMAW,
  wadi: WADI,
  nightbloom: NIGHTBLOOM,
  mirror: MIRROR, // CAMPAIGN (package C): reward maps after the six, before Uncharted
  terraces: TERRACES, // CAMPAIGN (package C)
  veinfall: VEINFALL, // CAMPAIGN (package D): a reward map, locked until mission 9 is won (app/arsenal CAMPAIGN_MAPS)
};

/** Generated maps (P4-F): the id, and the seed a 'gen' run without `mapSeed` plays (first validated seed). */
export const GEN_MAP: MapId = 'gen';
export const DEFAULT_GEN_SEED: number = GEN_SEEDS[0]!;

export { GEN_SEEDS, GLASSPAN, MIRAGE, MIRROR, NIGHTBLOOM, SCAR, TERRACES, TWINMAW, VEINFALL, WADI };

// Map accessor (PHASE2 §A.2): every sim, render and UI reader resolves the battlefield through mapOf(s) / getMap(id).
// Lane paths are compiled once per map id (module cache; pure: the cache holds only derived, immutable data).
import { DEFAULT_GEN_SEED, DEFAULT_MAP, GEN_MAP, MAPS } from './data/maps';
import { generateMap } from './mapgen';
import { buildPath, pointAt, type Path } from './path';
import type { GameConfig, GameState, LaneId, MapDef, MapId } from './types';

export interface CompiledMap extends MapDef {
  /** Cache key: the map id, or 'gen:<seed>' for a generated map (P4-F). Render / UI compare maps by key. */
  key: string;
  paths: Partial<Record<LaneId, Path>>;
  /** Lane ids present in `lanes`, ground lanes first (stable iteration order). */
  laneIds: LaneId[];
  /** Nearest ground lane of each pad (P3-F: one-sided storms on `storm: 'alternate'` maps dim only that flank). */
  padLane: LaneId[];
}

/** Camera pan clamp = map bounds inset by this much (The Scar: ±60 / ±40). */
export const CAMERA_PAN_INSET = 4;

const cache = new Map<string, CompiledMap>();
/** Generated maps kept compiled (a session plays few; the bound only protects tooling that sweeps many seeds). */
const GEN_CACHE_MAX = 64;

/** Cache key of a map definition (id, plus the seed of a generated map). */
export function mapKey(def: Pick<MapDef, 'id' | 'seed'>): string {
  return def.seed === undefined ? def.id : `${def.id}:${def.seed}`;
}

/** uint32 generator seed of a config-level value (absent / invalid = DEFAULT_GEN_SEED). */
export function genSeedOf(mapSeed: number | undefined): number {
  return typeof mapSeed === 'number' && Number.isFinite(mapSeed) ? mapSeed >>> 0 : DEFAULT_GEN_SEED;
}

function compile(def: MapDef): CompiledMap {
  const paths: Partial<Record<LaneId, Path>> = {};
  for (const id of Object.keys(def.lanes) as LaneId[]) paths[id] = buildPath(def.lanes[id]!);
  const laneIds = [...def.groundLanes, ...def.airLanes].filter((id) => paths[id]);
  const padLane = def.pads.map((pad) => {
    let best = def.groundLanes[0]!;
    let bestD = Infinity;
    for (const id of def.groundLanes) {
      const path = paths[id];
      if (!path) continue;
      for (let d = 0; d <= path.length; d += 1) {
        const q = pointAt(path, d);
        const d2 = (q.x - pad.x) ** 2 + (q.z - pad.z) ** 2;
        if (d2 < bestD) { bestD = d2; best = id; }
      }
    }
    return best;
  });
  return { ...def, key: mapKey(def), paths, laneIds, padLane };
}

/** True when the id can be played: a MapDef in the registry, or the generated map (P4-F). */
export function isMapRegistered(id: MapId): boolean {
  return MAPS[id] !== undefined || id === GEN_MAP;
}

/** Handcrafted map ids, registry order (select strip, daily rotation, balance matrix). 'gen' is not listed. */
export function registeredMaps(): MapId[] {
  return Object.keys(MAPS) as MapId[];
}

/**
 * Compiled map for an id; unregistered / absent ids fall back to The Scar. `seed` selects the generated map of
 * id 'gen' (absent = DEFAULT_GEN_SEED) and is ignored for every other id.
 */
export function getMap(id: MapId | undefined = DEFAULT_MAP, seed?: number): CompiledMap {
  if (id === GEN_MAP) {
    const s = genSeedOf(seed);
    const key = `${GEN_MAP}:${s}`;
    let g = cache.get(key);
    if (!g) {
      let gens = 0;
      for (const k of cache.keys()) if (k.startsWith(`${GEN_MAP}:`)) gens++;
      if (gens >= GEN_CACHE_MAX) for (const k of [...cache.keys()]) if (k.startsWith(`${GEN_MAP}:`)) cache.delete(k);
      g = compile(generateMap(s));
      cache.set(key, g);
    }
    return g;
  }
  const key: MapId = id !== undefined && MAPS[id] ? id : DEFAULT_MAP;
  let m = cache.get(key);
  if (!m) {
    m = compile(MAPS[key]!);
    cache.set(key, m);
  }
  return m;
}

/** Compiled map of a definition (render builders receive MapDefs; a generated one resolves through its seed). */
export function compiledOf(def: Pick<MapDef, 'id' | 'seed'>): CompiledMap {
  return getMap(def.id, def.seed);
}

export function mapOfConfig(c: Pick<GameConfig, 'map' | 'mapSeed'>): CompiledMap {
  return getMap(c.map, c.mapSeed);
}

/** The battlefield of a run. */
export function mapOf(s: GameState): CompiledMap {
  return getMap(s.config.map, s.config.mapSeed);
}

/**
 * True when the current storm cuts the range of a turret on `padId`: table storms (no stormSide) cover the whole map;
 * a one-sided storm (`storm: 'alternate'` maps, P3-A) only the pads whose nearest ground lane it sweeps (P3-F).
 */
export function stormCoversPad(s: GameState, padId: number): boolean {
  if (!s.storm) return false;
  if (s.stormSide === undefined) return true;
  return mapOf(s).padLane[padId] === s.stormSide;
}

/** Lane path of a run; throws on a lane the map does not have (a broken state, never silently ignored). */
export function laneOf(s: GameState, lane: LaneId): Path {
  const p = mapOf(s).paths[lane];
  if (!p) throw new Error(`map ${s.config.map ?? DEFAULT_MAP} has no lane ${lane}`);
  return p;
}

/** Play box (bbox of cameraHull). */
export function playBoxOf(m: { cameraHull: readonly (readonly [number, number])[] }): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of m.cameraHull) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

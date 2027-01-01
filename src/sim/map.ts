// Map accessor (PHASE2 §A.2): every sim, render and UI reader resolves the battlefield through mapOf(s) / getMap(id).
// Lane paths are compiled once per map id (module cache; pure: the cache holds only derived, immutable data).
import { DEFAULT_MAP, MAPS } from './data/maps';
import { buildPath, type Path } from './path';
import type { GameConfig, GameState, LaneId, MapDef, MapId } from './types';

export interface CompiledMap extends MapDef {
  paths: Partial<Record<LaneId, Path>>;
  /** Lane ids present in `lanes`, ground lanes first (stable iteration order). */
  laneIds: LaneId[];
}

/** Camera pan clamp = map bounds inset by this much (The Scar: ±60 / ±40). */
export const CAMERA_PAN_INSET = 4;

const cache = new Map<MapId, CompiledMap>();

function compile(def: MapDef): CompiledMap {
  const paths: Partial<Record<LaneId, Path>> = {};
  for (const id of Object.keys(def.lanes) as LaneId[]) paths[id] = buildPath(def.lanes[id]!);
  const laneIds = [...def.groundLanes, ...def.airLanes].filter((id) => paths[id]);
  return { ...def, paths, laneIds };
}

/** True when the id has a MapDef in the registry. */
export function isMapRegistered(id: MapId): boolean {
  return MAPS[id] !== undefined;
}

/** Registered map ids, registry order (select strip, daily rotation). */
export function registeredMaps(): MapId[] {
  return Object.keys(MAPS) as MapId[];
}

/** Compiled map for an id; unregistered / absent ids fall back to The Scar. */
export function getMap(id: MapId | undefined = DEFAULT_MAP): CompiledMap {
  const key: MapId = id !== undefined && MAPS[id] ? id : DEFAULT_MAP;
  let m = cache.get(key);
  if (!m) {
    m = compile(MAPS[key]!);
    cache.set(key, m);
  }
  return m;
}

export function mapOfConfig(c: Pick<GameConfig, 'map'>): CompiledMap {
  return getMap(c.map);
}

/** The battlefield of a run. */
export function mapOf(s: GameState): CompiledMap {
  return getMap(s.config.map);
}

/** Lane path of a run; throws on a lane the map does not have (a broken state, never silently ignored). */
export function laneOf(s: GameState, lane: LaneId): Path {
  const p = getMap(s.config.map).paths[lane];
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

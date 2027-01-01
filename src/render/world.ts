// Static world: lights, fog, sky, weather (one instance each, re-tinted per map from its Look, P3-A) + terrain, props,
// pads and the fortress placement (per map). setMap() swaps the map-dependent part in place, keeping the scene and
// every view that holds it.
import * as THREE from 'three';
import { compiledOf, mapKey } from '../sim/map';
import { buildFortress, placeFortress, type Fortress } from './fortress';
import { lookOf, type Look } from './looks';
import { SCAR_LOOK } from './looks/scar';
import { buildPads, buildProps, padRimGeometry } from './props';
import { applySkyLook, buildSky } from './sky';
import { buildTerrain } from './terrain';
import { Weather, type StormArea } from './weather';
import type { LaneId, MapDef, MapId } from '../sim/types';

export interface World {
  scene: THREE.Scene;
  /** Current pad meshes (replaced by setMap: read the property, do not cache it). */
  pads: THREE.InstancedMesh;
  padRims: THREE.InstancedMesh;
  fortress: Fortress;
  fog: THREE.FogExp2;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: THREE.Mesh;
  weather: Weather;
  /** Id of the map the world was last built for. */
  mapId: MapId;
  /** Cache key of that map (sim/map mapKey: id, or 'gen:<seed>' for generated maps, P4-F). */
  mapKey: string;
  /** Dispose the map-dependent meshes and build them for `map` (same scene, same fortress object). */
  setMap(map: MapDef): void;
  /** Ground area of a one-sided storm on `side`'s lane (P3-A); null for undefined (table storms). */
  stormArea(side: LaneId | undefined): StormArea | null;
  /** Free every geometry, material and texture the world owns (scene is emptied). */
  dispose(): void;
}

export const FOG_CLEAR = 0.0034;
export const FOG_STORM = 0.0125;
/** Calm / storm fog colours of the current map's look (mutated in place by buildWorld / setMap; main.ts lerps them). */
export const FOG_COLOR = new THREE.Color(SCAR_LOOK.fog);
export const FOG_STORM_COLOR = new THREE.Color(SCAR_LOOK.fogStorm);

/** Unit vector toward the sun of a look. */
function sunDirection(look: Look): THREE.Vector3 {
  const elev = THREE.MathUtils.degToRad(look.sun.elevation);
  const az = THREE.MathUtils.degToRad(look.sun.azimuth);
  return new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
}

/** Centre + radius of a lane's vertices (radius padded by the lane width, at least 18). */
function laneArea(map: MapDef, lane: LaneId): StormArea | null {
  const pts = map.lanes[lane];
  if (!pts || pts.length === 0) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const x = (minX + maxX) / 2;
  const z = (minZ + maxZ) / 2;
  let r = 18;
  for (const p of pts) r = Math.max(r, Math.hypot(p.x - x, p.z - z) + map.laneWidth);
  return { x, z, r };
}

/** Geometries that outlive a map rebuild (shared across maps). */
const KEEP = new Set<THREE.BufferGeometry>();

function disposeMaterial(m: THREE.Material): void {
  for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
  m.dispose();
}

/** Dispose geometry / materials / textures of an object tree (shared geometries in KEEP survive). */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry && !KEEP.has(mesh.geometry)) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach(disposeMaterial);
    else if (mat) disposeMaterial(mat);
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}

export function buildWorld(map: MapDef, opts: { shadowMapSize?: number } = {}): World {
  KEEP.add(padRimGeometry());
  const look0 = lookOf(map);
  FOG_COLOR.setHex(look0.fog);
  FOG_STORM_COLOR.setHex(look0.fogStorm);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look0.fog);
  const fog = new THREE.FogExp2(look0.fog, FOG_CLEAR);
  scene.fog = fog;
  const hemi = new THREE.HemisphereLight(look0.hemi.sky, look0.hemi.ground, look0.hemi.intensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(look0.sun.color, 3.0);
  const dir = sunDirection(look0);
  sun.position.copy(dir).multiplyScalar(150);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.shadowMapSize ?? 2048, opts.shadowMapSize ?? 2048);
  const sc = sun.shadow.camera;
  sc.left = -95; sc.right = 95; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 330;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const sky = buildSky(dir, look0);
  scene.add(sky);

  // map-dependent part lives in one group so setMap can swap it wholesale
  let mapGroup = new THREE.Group();
  const fill = (m: MapDef): { pads: THREE.InstancedMesh; rims: THREE.InstancedMesh } => {
    mapGroup.add(buildTerrain(m));
    for (const p of buildProps(m)) mapGroup.add(p);
    const built = buildPads(m);
    mapGroup.add(built.pads, built.rims);
    return built;
  };
  scene.add(mapGroup);
  const first = fill(map);

  const fortress = buildFortress(map);
  scene.add(fortress.group);
  const weather = new Weather();
  weather.setColors(look0.weather.color, look0.weather.storm);
  scene.add(weather.mesh);

  /** Re-tint lights, fog, sky and weather for a look (the objects stay; main.ts keeps driving the storm lerp). */
  const applyLook = (look: Look): void => {
    FOG_COLOR.setHex(look.fog);
    FOG_STORM_COLOR.setHex(look.fogStorm);
    fog.color.setHex(look.fog);
    (scene.background as THREE.Color).setHex(look.fog);
    hemi.color.setHex(look.hemi.sky);
    hemi.groundColor.setHex(look.hemi.ground);
    hemi.intensity = look.hemi.intensity;
    sun.color.setHex(look.sun.color);
    const d = sunDirection(look);
    sun.position.copy(d).multiplyScalar(150);
    sun.updateMatrixWorld();
    applySkyLook(sky, look, d);
    weather.setColors(look.weather.color, look.weather.storm);
  };
  const areas = new Map<string, StormArea | null>();
  let current: MapDef = map;

  const world: World = {
    scene, pads: first.pads, padRims: first.rims, fortress, fog, sun, hemi, sky, weather, mapId: map.id, mapKey: mapKey(map),
    setMap(m) {
      scene.remove(mapGroup);
      disposeObject(mapGroup);
      mapGroup = new THREE.Group();
      scene.add(mapGroup);
      const built = fill(m);
      world.pads = built.pads;
      world.padRims = built.rims;
      placeFortress(fortress, m);
      applyLook(lookOf(m));
      world.mapId = m.id;
      world.mapKey = mapKey(m);
      current = m;
    },
    stormArea(side) {
      if (side === undefined) return null;
      const key = `${world.mapKey}:${side}`;
      if (!areas.has(key)) areas.set(key, laneArea(compiledOf(current), side));
      return areas.get(key)!;
    },
    dispose() {
      disposeObject(scene);
      scene.clear();
    },
  };
  return world;
}

// Static world: lights, fog, sky, weather (map-independent) + terrain, props, pads and the fortress placement
// (per map). setMap() swaps the map-dependent part in place, keeping the scene and every view that holds it.
import * as THREE from 'three';
import { buildFortress, placeFortress, type Fortress } from './fortress';
import { C } from './palette';
import { buildPads, buildProps, padRimGeometry } from './props';
import { buildSky } from './sky';
import { buildTerrain } from './terrain';
import { Weather } from './weather';
import type { MapDef, MapId } from '../sim/types';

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
  /** Dispose the map-dependent meshes and build them for `map` (same scene, same fortress object). */
  setMap(map: MapDef): void;
  /** Free every geometry, material and texture the world owns (scene is emptied). */
  dispose(): void;
}

export const FOG_CLEAR = 0.0034;
export const FOG_STORM = 0.0125;
export const FOG_COLOR = new THREE.Color(C.fog);
export const FOG_STORM_COLOR = new THREE.Color(0xc48a52);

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
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.fog);
  const fog = new THREE.FogExp2(C.fog, FOG_CLEAR);
  scene.fog = fog;
  const hemi = new THREE.HemisphereLight(0x8fb4ff, 0xc98a55, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(C.sun, 3.0);
  const elev = THREE.MathUtils.degToRad(38);
  const az = THREE.MathUtils.degToRad(-35);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev));
  sun.position.copy(dir).multiplyScalar(150);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.shadowMapSize ?? 2048, opts.shadowMapSize ?? 2048);
  const sc = sun.shadow.camera;
  sc.left = -95; sc.right = 95; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 330;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const sky = buildSky(dir);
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
  scene.add(weather.mesh);

  const world: World = {
    scene, pads: first.pads, padRims: first.rims, fortress, fog, sun, hemi, sky, weather, mapId: map.id,
    setMap(m) {
      scene.remove(mapGroup);
      disposeObject(mapGroup);
      mapGroup = new THREE.Group();
      scene.add(mapGroup);
      const built = fill(m);
      world.pads = built.pads;
      world.padRims = built.rims;
      placeFortress(fortress, m);
      world.mapId = m.id;
    },
    dispose() {
      disposeObject(scene);
      scene.clear();
    },
  };
  return world;
}

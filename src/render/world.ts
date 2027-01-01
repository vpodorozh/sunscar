// Static world: lights, fog, sky, terrain, props, pads, fortress, weather.
import * as THREE from 'three';
import { buildFortress, type Fortress } from './fortress';
import { C } from './palette';
import { buildPads, buildProps } from './props';
import { buildSky } from './sky';
import { buildTerrain } from './terrain';
import { Weather } from './weather';

export interface World {
  scene: THREE.Scene;
  pads: THREE.InstancedMesh;
  padRims: THREE.InstancedMesh;
  fortress: Fortress;
  fog: THREE.FogExp2;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: THREE.Mesh;
  weather: Weather;
}

export const FOG_CLEAR = 0.0034;
export const FOG_STORM = 0.0125;
export const FOG_COLOR = new THREE.Color(C.fog);
export const FOG_STORM_COLOR = new THREE.Color(0xc48a52);

export function buildWorld(opts: { shadowMapSize?: number } = {}): World {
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
  scene.add(buildTerrain());
  for (const p of buildProps()) scene.add(p);
  const { pads, rims } = buildPads();
  scene.add(pads, rims);
  const fortress = buildFortress();
  scene.add(fortress.group);
  const weather = new Weather();
  scene.add(weather.mesh);
  return { scene, pads, padRims: rims, fortress, fog, sun, hemi, sky, weather };
}

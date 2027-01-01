// Pads (octagonal plates with emissive rim), rocks, brutalist ruins, lane-entrance pylons.
import * as THREE from 'three';
import { getMap } from '../sim/map';
import { directionAt, pointAt, type Path } from '../sim/path';
import type { MapDef } from '../sim/types';
import { Geo, P } from './geometry/builders';
import { glowMaterial } from './materials';
import { C } from './palette';
import { groundHeight, laneDistance, vnoise } from './terrain';

export interface Pads { pads: THREE.InstancedMesh; rims: THREE.InstancedMesh }

/** Pad rim ring, shared by every pad mesh and PadStates' outer rings; never disposed (map rebuilds keep it). */
let rimGeoShared: THREE.BufferGeometry | null = null;
export function padRimGeometry(): THREE.BufferGeometry {
  if (!rimGeoShared) {
    const g = new THREE.TorusGeometry(2.5, 0.09, 3, 8);
    g.rotateX(Math.PI / 2);
    g.rotateZ(0);
    g.rotateY(Math.PI / 8);
    rimGeoShared = g;
  }
  return rimGeoShared;
}

export function buildPads(map: MapDef): Pads {
  const pg = new Geo();
  pg.cyl(2.35, 2.6, 0.32, 8, { y: 0.16, ry: Math.PI / 8, color: 0xffffff });
  pg.cyl(1.7, 1.8, 0.1, 8, { y: 0.36, ry: Math.PI / 8, color: 0xb0b0b0 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    pg.box(0.5, 0.08, 0.2, { x: Math.cos(a) * 2.05, y: 0.34, z: Math.sin(a) * 2.05, ry: -a, color: 0x505050 });
  }
  const padGeo = pg.build();
  const rimGeo = padRimGeometry();
  const n = map.pads.length;
  const padMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.55 });
  const pads = new THREE.InstancedMesh(padGeo, padMat, n);
  const rims = new THREE.InstancedMesh(rimGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
  const m = new THREE.Matrix4();
  const idle = new THREE.Color(C.padIdle);
  const rimCol = new THREE.Color(C.soliteOrange);
  map.pads.forEach((p, id) => {
    pads.setMatrixAt(id, m.makeTranslation(p.x, 0, p.z));
    pads.setColorAt(id, idle);
    rims.setMatrixAt(id, m.makeTranslation(p.x, 0.34, p.z));
    rims.setColorAt(id, rimCol);
  });
  pads.receiveShadow = true;
  return { pads, rims };
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clearOf(map: MapDef, x: number, z: number, margin: number): boolean {
  if (laneDistance(map, { x, z }) < 2.5 + margin) return false;
  for (const p of map.pads) if (Math.hypot(p.x - x, p.z - z) < 3.2 + margin) return false;
  const FORTRESS_MIN = map.fortress.min;
  const FORTRESS_MAX = map.fortress.max;
  if (x > FORTRESS_MIN.x - 5 - margin && x < FORTRESS_MAX.x + 4 + margin && z > FORTRESS_MIN.z - 4 - margin && z < FORTRESS_MAX.z + 4 + margin) return false;
  return true;
}

/**
 * Where a lane's chevrons stop: the first vertex it shares with an earlier ground lane (the merge point; The Scar's
 * lane B joins A at (8, 0), 66 before its end), else 3 short of the gate.
 */
function chevronStop(map: MapDef, index: number, lane: Path): number {
  const pts = map.lanes[map.groundLanes[index]!]!;
  for (let i = 0; i < pts.length; i++) {
    for (let j = 0; j < index; j++) {
      const other = map.lanes[map.groundLanes[j]!];
      if (other && other.some((q) => q.x === pts[i]!.x && q.z === pts[i]!.z)) return lane.cum[i]!;
    }
  }
  return lane.length - 3;
}

export function buildProps(map: MapDef): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const r = mulberry(map.terrainSeed);
  const edgeX = Math.max(-map.bounds.min.x, map.bounds.max.x) + 2;
  const edgeZ = Math.max(-map.bounds.min.z, map.bounds.max.z) + 2;
  const paths = getMap(map.id).paths;
  // rocks: instanced flattened icosahedra
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const N = 150;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, N);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const v = new THREE.Vector3();
  const col = new THREE.Color();
  let k = 0;
  let guard = 0;
  while (k < N && guard++ < 4000) {
    // cluster rocks: pick a cluster centre by noise
    const x = -120 + r() * 240;
    const z = -95 + r() * 190;
    if (!clearOf(map, x, z, 1.5)) continue;
    if (vnoise(x * 0.05 + 7, z * 0.05) < 0.5) continue;
    const outside = Math.abs(x) > edgeX || Math.abs(z) > edgeZ;
    const big = outside && r() < 0.3;
    const sc = big ? 1.4 + r() * 1.6 : 0.3 + r() * 0.8;
    s.set(sc * (1 + r() * 0.6), sc * (0.45 + r() * 0.5), sc * (1 + r() * 0.5));
    e.set(r() * 0.5, r() * Math.PI * 2, r() * 0.4);
    q.setFromEuler(e);
    v.set(x, groundHeight(x, z) + s.y * 0.25, z);
    m.compose(v, q, s);
    rocks.setMatrixAt(k, m);
    col.setHex(C.rock).multiplyScalar(0.8 + r() * 0.45);
    rocks.setColorAt(k, col);
    k++;
  }
  rocks.count = k;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  out.push(rocks);

  // brutalist ruins: half-buried slabs and broken pylons at the edges (look 'scar' spots; clearOf drops any that
  // collide with another map's lanes / pads)
  const g = new Geo();
  const spots: [number, number, number][] = [
    [-50, -46, 0.3], [-18, -48, -0.2], [22, -46, 0.5], [46, -40, 0.1], [-72, 2, 1.2], [-52, 46, -0.4],
    [-22, 48, 0.2], [14, 46, 0.8], [44, 40, -0.3], [72, -24, 0.2], [74, 20, 0.6],
  ];
  for (const [x, z, ry] of spots) {
    if (!clearOf(map, x, z, 1)) continue;
    const y0 = groundHeight(x, z) - 0.6;
    const h = 3 + r() * 4;
    const tilt = (r() - 0.5) * 0.3;
    g.box(2.2 + r() * 1.5, h, 1.2 + r() * 0.8, { x, y: y0 + h / 2, z, ry, rz: tilt, color: r() < 0.5 ? P.sand : P.sandDark });
    if (r() < 0.6) g.box(5 + r() * 3, 0.9, 1.4, { x: x + 1.5, y: y0 + 0.3, z: z + 1.2, ry: ry + 0.4, rz: 0.15, color: P.sandDark });
    if (r() < 0.4) g.box(0.2, h * 0.6, 0.2, { x: x + 0.9, y: y0 + h * 0.5, z: z + 0.7, ry, color: C.soliteBlue, glow: 0.5 });
  }
  // lane-entrance pylons (spawn gates), red-lit
  const entrances = map.groundLanes.map((id) => map.lanes[id]![0]!);
  for (const p of entrances) {
    for (const side of [-1, 1]) {
      const x = p.x + 2;
      const z = p.z + side * 4.6;
      g.box(1.4, 7, 1.4, { x, y: 3.2, z, rz: 0.08 * side, color: P.dark });
      g.box(0.3, 5, 0.3, { x: x + 0.75, y: 3.6, z, color: C.enemyEmissive, glow: 1.2 });
      g.box(2, 0.6, 2, { x, y: 6.8, z, color: P.metal });
    }
  }
  // lane direction chevrons (dim, readable flow toward the gate)
  const dir = { x: 0, z: 0 };
  const pt = { x: 0, z: 0 };
  map.groundLanes.forEach((id, index) => {
    const lane = paths[id];
    if (!lane) return;
    const stop = chevronStop(map, index, lane);
    for (let d = 6; d < stop; d += 7) {
      pointAt(lane, d, pt);
      directionAt(lane, d, dir);
      const yaw = Math.atan2(dir.x, dir.z);
      for (const side of [-1, 1]) {
        g.box(0.22, 0.04, 1.5, { x: pt.x - dir.x * 0.35 + Math.cos(yaw) * side * 0.5, y: 0.02, z: pt.z - dir.z * 0.35 - Math.sin(yaw) * side * 0.5, ry: yaw + side * 0.75, color: 0xff5a2a, glow: 0.35 });
      }
    }
  });
  const ruinMat = glowMaterial({ glowColor: 0xffffff, glowIntensity: 2, roughness: 0.9, metalness: 0.05 });
  const ruins = new THREE.Mesh(g.build(), ruinMat);
  ruins.castShadow = true;
  ruins.receiveShadow = true;
  out.push(ruins);
  return out;
}

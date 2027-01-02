// Pads (octagonal plates with emissive rim), rocks, brutalist ruins, lane-entrance pylons; per-map prop sets from the
// map's Look (P3-A): glass shards and fulgurite spires (Glasspan), fang spires and mesas (Twin Maw).
import * as THREE from 'three';
import { compiledOf } from '../sim/map';
import { directionAt, pointAt, type Path } from '../sim/path';
import type { MapDef } from '../sim/types';
import { Geo, P } from './geometry/builders';
import { lookOf, type Look } from './looks';
import { glowMaterial, liftFromFog } from './materials';
import { C } from './palette';
import { groundHeight, laneDistance, vnoise } from './terrain';
import { wetDistance } from './waterShape';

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
  const padMat = liftFromFog(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.55 }));
  const pads = new THREE.InstancedMesh(padGeo, padMat, n);
  // rims are state markers (offline, armed, selected): unfogged, and drawn after the flood water (renderOrder 2) so a
  // submerged pad still shows its state through the water (release review #1 S2)
  const rims = new THREE.InstancedMesh(rimGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false, transparent: true }), n);
  rims.renderOrder = 3;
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

/** True when (x, z) is free of lanes, pads, the fortress and (MAPS2) water; `water: false` skips the water test. */
/** CAMPAIGN C: render-only structures per map that props and flora keep clear of: [x, z, radius] (the mirror tower). */
const KEEP_CLEAR: Partial<Record<string, [number, number, number][]>> = { mirror: [[-6, 1, 4.2]] };

export function clearOf(map: MapDef, x: number, z: number, margin: number, water = true): boolean {
  if (laneDistance(map, { x, z }) < 2.5 + margin) return false;
  for (const [kx, kz, kr] of KEEP_CLEAR[map.id] ?? []) if (Math.hypot(x - kx, z - kz) < kr + margin) return false;
  if (water && wetDistance(lookOf(map).terrain.water, x, z) < 0.5) return false; // MAPS2: nothing stands in the water
  for (const p of map.pads) if (Math.hypot(p.x - x, p.z - z) < 3.2 + margin) return false;
  const FORTRESS_MIN = map.fortress.min;
  const FORTRESS_MAX = map.fortress.max;
  if (x > FORTRESS_MIN.x - 5 - margin && x < FORTRESS_MAX.x + 4 + margin && z > FORTRESS_MIN.z - 4 - margin && z < FORTRESS_MAX.z + 4 + margin) return false;
  return true;
}

/**
 * The section of a lane that draws chevrons: [start, stop]. It stops at the first vertex it shares with an earlier
 * ground lane (the merge point; The Scar's lane B joins A at (8, 0), 66 before its end), else 3 short of the gate.
 * MAPS2: a lane whose first vertices are shared with an earlier lane (a common spawn trunk that forks) starts at the
 * last vertex of that shared prefix, so the trunk is not drawn twice.
 */
function chevronSpan(map: MapDef, index: number, lane: Path): [number, number] {
  const pts = map.lanes[map.groundLanes[index]!]!;
  const shared = (i: number): boolean => {
    for (let j = 0; j < index; j++) {
      const other = map.lanes[map.groundLanes[j]!];
      if (other && other.some((q) => q.x === pts[i]!.x && q.z === pts[i]!.z)) return true;
    }
    return false;
  };
  let first = 0;
  while (first < pts.length && shared(first)) first++;
  const start = first > 0 ? lane.cum[first - 1]! : 0;
  for (let i = first; i < pts.length; i++) if (shared(i)) return [start, lane.cum[i]!];
  return [start, lane.length - 3];
}

export function buildProps(map: MapDef): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const look = lookOf(map);
  const LP = look.props;
  const r = mulberry(map.terrainSeed);
  const edgeX = Math.max(-map.bounds.min.x, map.bounds.max.x) + 2;
  const edgeZ = Math.max(-map.bounds.min.z, map.bounds.max.z) + 2;
  const paths = compiledOf(map).paths;
  // rocks: instanced flattened icosahedra
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const N = LP.rocks;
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
    const sc = (big ? 1.4 + r() * 1.6 : 0.3 + r() * 0.8) * (big ? LP.rockBig : 1);
    s.set(sc * (1 + r() * 0.6), sc * (0.45 + r() * 0.5), sc * (1 + r() * 0.5));
    e.set(r() * 0.5, r() * Math.PI * 2, r() * 0.4);
    q.setFromEuler(e);
    v.set(x, groundHeight(x, z) + s.y * 0.25, z);
    m.compose(v, q, s);
    rocks.setMatrixAt(k, m);
    col.setHex(LP.rockColor).multiplyScalar(0.8 + r() * 0.45);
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
  for (const [x, z, ry] of LP.ruins ? spots : []) {
    if (!clearOf(map, x, z, 1)) continue;
    const y0 = groundHeight(x, z) - 0.6;
    const h = 3 + r() * 4;
    const tilt = (r() - 0.5) * 0.3;
    g.box(2.2 + r() * 1.5, h, 1.2 + r() * 0.8, { x, y: y0 + h / 2, z, ry, rz: tilt, color: r() < 0.5 ? P.sand : P.sandDark });
    if (r() < 0.6) g.box(5 + r() * 3, 0.9, 1.4, { x: x + 1.5, y: y0 + 0.3, z: z + 1.2, ry: ry + 0.4, rz: 0.15, color: P.sandDark });
    if (r() < 0.4) g.box(0.2, h * 0.6, 0.2, { x: x + 0.9, y: y0 + h * 0.5, z: z + 0.7, ry, color: C.soliteBlue, glow: 0.5 });
  }
  // lane-entrance pylons (spawn gates), red-lit, facing down the first lane segment (The Scar's lanes start toward +x)
  for (const id of map.groundLanes) {
    const [p, q] = map.lanes[id]! as [{ x: number; z: number }, { x: number; z: number }];
    const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const fx = (q.x - p.x) / len;
    const fz = (q.z - p.z) / len;
    const ry = -Math.atan2(fz, fx);
    for (const side of [-1, 1]) {
      const x = p.x + fx * 2 - fz * side * 4.6;
      const z = p.z + fz * 2 + fx * side * 4.6;
      g.box(1.4, 7, 1.4, { x, y: 3.2, z, ry, rz: 0.08 * side, color: P.dark });
      g.box(0.3, 5, 0.3, { x: x + fx * 0.75, y: 3.6, z: z + fz * 0.75, ry, color: C.enemyEmissive, glow: 1.2 });
      g.box(2, 0.6, 2, { x, y: 6.8, z, ry, color: P.metal });
    }
  }
  // lane direction chevrons (dim, readable flow toward the gate). Their own mesh: a gameplay object for storm fog, and
  // drawn after the flood water (renderOrder 3) so the bed lane still reads under a flood (release review #1 S2)
  const lg = new Geo();
  let chevN = 0;
  const dir = { x: 0, z: 0 };
  const pt = { x: 0, z: 0 };
  map.groundLanes.forEach((id, index) => {
    const lane = paths[id];
    if (!lane) return;
    const [start, stop0] = chevronSpan(map, index, lane);
    // MAPS2 gate maps: the gate view draws the branch chevrons (open branch bright, shut branch dim)
    const gates = map.mechanic?.kind === 'gates' ? map.mechanic : null;
    const stop = gates ? Math.min(stop0, gates.fork) : stop0;
    for (let d = Math.max(6, start + 4); d < stop; d += 7) {
      pointAt(lane, d, pt);
      directionAt(lane, d, dir);
      const yaw = Math.atan2(dir.x, dir.z);
      for (const side of [-1, 1]) {
        chevN++;
        lg.box(0.22, 0.04, 1.5, { x: pt.x - dir.x * 0.35 + Math.cos(yaw) * side * 0.5, y: 0.02, z: pt.z - dir.z * 0.35 - Math.sin(yaw) * side * 0.5, ry: yaw + side * 0.75, color: 0xff5a2a, glow: 0.35 });
      }
    }
  });
  if (LP.spires) spires(map, LP.spires, r, g);
  if (LP.fangs) fangs(map, LP.fangs, r, g);
  if (LP.mesas) mesas(map, LP.mesas, r, g);
  const ruinMat = glowMaterial({ glowColor: 0xffffff, glowIntensity: 2, roughness: 0.9, metalness: 0.05 });
  const ruins = new THREE.Mesh(g.build(), ruinMat);
  ruins.castShadow = true;
  ruins.receiveShadow = true;
  out.push(ruins);
  if (chevN > 0) {
    const chevrons = new THREE.Mesh(lg.build(), glowMaterial({ glowColor: 0xffffff, glowIntensity: 2, roughness: 0.9, metalness: 0.05, gameplay: true, transparent: true }));
    chevrons.renderOrder = 3;
    chevrons.receiveShadow = true;
    chevrons.name = 'lane-chevrons';
    out.push(chevrons);
  }
  if (LP.shards) out.push(shards(map, LP.shards, r));
  return out;
}

type Rand = () => number;
const TAU = Math.PI * 2;

/** Glass shard clusters: instanced elongated octahedra leaning out of the pan, smoky teal / amber, glossy. */
function shards(map: MapDef, o: NonNullable<Look['props']['shards']>, r: Rand): THREE.InstancedMesh {
  const geo = new THREE.OctahedronGeometry(1, 0);
  geo.scale(0.32, 1, 0.22);
  geo.translate(0, 0.7, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.12, metalness: 0.35, flatShading: true, emissive: o.glow, emissiveIntensity: 0.06,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, o.count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const v = new THREE.Vector3();
  const col = new THREE.Color();
  let k = 0;
  let guard = 0;
  while (k < o.count && guard++ < 3000) {
    const cx = -100 + r() * 200;
    const cz = -80 + r() * 160;
    if (!clearOf(map, cx, cz, 2.5)) continue;
    const n = 2 + Math.floor(r() * 5);
    const base = o.colors[Math.floor(r() * o.colors.length)]!;
    for (let i = 0; i < n && k < o.count; i++) {
      const a = r() * TAU;
      const d = r() * 1.6;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      const h = (0.6 + r() * 1.8) * (Math.abs(cx) > 66 || Math.abs(cz) > 46 ? 1.8 : 1);
      sc.set(h * (0.7 + r() * 0.5), h, h * (0.7 + r() * 0.5));
      e.set((r() - 0.5) * 0.9, r() * TAU, (r() - 0.5) * 0.9);
      q.setFromEuler(e);
      v.set(x, groundHeight(x, z) - 0.15, z);
      m.compose(v, q, sc);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, col.setHex(base).multiplyScalar(0.8 + r() * 0.5));
      k++;
    }
  }
  mesh.count = k;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Fulgurite spires: tall, kinked glass columns with a glowing tip, standing off the lanes toward the pan's edge. */
function spires(map: MapDef, o: NonNullable<Look['props']['spires']>, r: Rand, g: Geo): void {
  let placed = 0;
  let guard = 0;
  while (placed < o.count && guard++ < 400) {
    const a = r() * TAU;
    const rad = 0.75 + r() * 0.5;
    const x = Math.cos(a) * 70 * rad;
    const z = Math.sin(a) * 50 * rad;
    if (!clearOf(map, x, z, 4)) continue;
    let px = x;
    let pz = z;
    let y = groundHeight(x, z) - 0.5;
    const segs = 4 + Math.floor(r() * 3);
    let w = 1.1 + r() * 0.5;
    for (let i = 0; i < segs; i++) {
      const h = 2.2 + r() * 1.6;
      g.cyl(w * 0.7, w, h, 5, { x: px, y: y + h / 2, z: pz, ry: r() * TAU, rz: (r() - 0.5) * 0.25, rx: (r() - 0.5) * 0.25, color: o.color });
      y += h * 0.92;
      px += (r() - 0.5) * 0.9;
      pz += (r() - 0.5) * 0.9;
      w *= 0.78;
      if (r() < 0.45) g.octa(w * 1.2, { x: px + (r() - 0.5) * 1.5, y: y - h * 0.5, z: pz + (r() - 0.5) * 1.5, ry: r() * TAU, color: o.color });
    }
    g.octa(w * 0.9 + 0.2, { x: px, y: y + 0.3, z: pz, color: o.tip, glow: 1.4 });
    placed++;
  }
}

/** Fang spires: curved rock teeth, clustered around each lane mouth (the maws) and scattered along the canyon rim. */
function fangs(map: MapDef, o: NonNullable<Look['props']['fangs']>, r: Rand, g: Geo): void {
  /** Curved tooth: three tapering segments, each leaning further (rx) toward `yaw`. */
  const tooth = (x: number, z: number, h: number, lean: number, yaw: number) => {
    const w = h * 0.16;
    const sh = h / 3;
    let bx = x;
    let by = groundHeight(x, z) - 0.4;
    let bz = z;
    for (let i = 0; i < 3; i++) {
      const l = lean * (0.4 + i * 0.5);
      const up = Math.cos(l);
      const out = Math.sin(l);
      const ox = out * Math.sin(yaw);
      const oz = out * Math.cos(yaw);
      g.cyl(w * (1 - (i + 1) / 3.2), w * (1 - i / 3.2), sh, 5, {
        x: bx + ox * sh / 2, y: by + up * sh / 2, z: bz + oz * sh / 2, rx: l, ry: yaw, color: o.color,
      });
      bx += ox * sh * 0.95;
      by += up * sh * 0.95;
      bz += oz * sh * 0.95;
    }
  };
  // jaws: a ring of teeth around each lane entrance, leaning over the lane mouth
  for (const id of map.groundLanes) {
    const [p, q] = map.lanes[id]! as [{ x: number; z: number }, { x: number; z: number }];
    const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const fx = (q.x - p.x) / len;
    const fz = (q.z - p.z) / len;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const along = 6 + i * 5.5 + r() * 1.5;
        const off = 8 + r() * 2.5 + (i === 0 ? 1.5 : 0);
        const x = p.x + fx * along - fz * side * off;
        const z = p.z + fz * along + fx * side * off;
        if (!clearOf(map, x, z, 0.5)) continue;
        // lean toward the lane centreline (the jaw closes over the mouth)
        tooth(x, z, 9 + r() * 7 - i * 1.2, 0.3 + r() * 0.14, Math.atan2(fz * side, -fx * side));
      }
    }
    // a glowing ember slit between the first pair of teeth
    g.box(0.35, 3.4, 0.35, { x: p.x + fx * 3 - fz * 7.5, y: 1.7, z: p.z + fz * 3 + fx * 7.5, color: o.tip, glow: 1.2 });
    g.box(0.35, 3.4, 0.35, { x: p.x + fx * 3 + fz * 7.5, y: 1.7, z: p.z + fz * 3 - fx * 7.5, color: o.tip, glow: 1.2 });
  }
  // rim teeth
  let placed = 0;
  let guard = 0;
  while (placed < o.count && guard++ < 600) {
    const a = r() * TAU;
    const rad = 0.95 + r() * 0.45;
    const x = Math.cos(a) * 72 * rad;
    const z = Math.sin(a) * 52 * rad;
    if (!clearOf(map, x, z, 2)) continue;
    tooth(x, z, 5 + r() * 9, (r() - 0.5) * 0.5, r() * TAU);
    placed++;
  }
}

/** Mesas on the horizon: stacked, banded frustum blocks beyond the bounds. */
function mesas(map: MapDef, o: NonNullable<Look['props']['mesas']>, r: Rand, g: Geo): void {
  const ex = Math.max(-map.bounds.min.x, map.bounds.max.x);
  const ez = Math.max(-map.bounds.min.z, map.bounds.max.z);
  for (let i = 0; i < o.count; i++) {
    const a = (i / o.count) * TAU + r() * 0.4;
    const x = Math.cos(a) * (ex + 30 + r() * 30);
    const z = Math.sin(a) * (ez + 26 + r() * 24);
    const w = 14 + r() * 16;
    const d = 10 + r() * 12;
    const h = 10 + r() * 12;
    const y0 = groundHeight(x, z) - 1;
    const ry = r() * TAU;
    g.cyl(w * 0.42, w * 0.55, h * 0.55, 7, { x, y: y0 + h * 0.275, z, ry, color: o.color });
    g.cyl(w * 0.4, w * 0.42, h * 0.08, 7, { x, y: y0 + h * 0.59, z, ry, color: o.band });
    g.cyl(w * 0.3, w * 0.38, h * 0.38, 7, { x, y: y0 + h * 0.82, z, ry, color: o.color });
    g.box(d * 0.5, 0.6, d * 0.4, { x, y: y0 + h + 0.2, z, ry, color: o.band });
  }
}

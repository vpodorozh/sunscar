// MAPS2 §5.2 vegetation: low-poly, flat-shaded species (one InstancedMesh each), placed by a render-side generator
// seeded from the map's terrainSeed (the sim never sees any of it). Wind is a vertex-shader sway driven by two shared
// uniforms, so the per-frame CPU cost is one float. Budgets: count × QualityPreset.flora (grass × 0.7 more on
// mobile-low and only inside the camera box); only palms, acacias and cacti cast shadows; nothing receives them.
import * as THREE from 'three';
import { playBoxOf } from '../sim/map';
import type { MapDef } from '../sim/types';
import { Geo } from './geometry/builders';
import { lookOf, type FloraKind, type Look } from './looks';
import { clearOf } from './props';
import { groundHeight, laneDistance } from './terrain';
import { waterAt, wetDistance } from './waterShape';

type Rand = () => number;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------------------------
// shared wind uniforms (one clock for every flora material, grove palms and gate crystals included)

export const FLORA_WIND = {
  uTime: { value: 0 },
  /** x, z: sway amplitude (world units at a sway-1 vertex); w-less z component = angular speed. */
  uWind: { value: new THREE.Vector3(0.34, 0.16, 1.25) },
};
const BASE_WIND = FLORA_WIND.uWind.value.clone();

/** Advance the wind clock; `storm` 0..1 doubles the sway, `calm` scales it (reduced motion: 0.25). */
export function updateWind(time: number, storm: number, calm: number): void {
  FLORA_WIND.uTime.value = time;
  const k = (1 + storm) * calm;
  FLORA_WIND.uWind.value.set(BASE_WIND.x * k, BASE_WIND.y * k, BASE_WIND.z * (1 + storm * 0.6));
}

export type FloraMaterial = THREE.MeshStandardMaterial & { userData: { glow: { value: number } } };

/**
 * Flora material: vertex colours, per-vertex `tint` mask (1 = takes the instance colour, 0 = keeps its own, e.g. a
 * trunk), per-vertex `glow` (emissive) and `sway` (0 at the root … 1 at the tip, already scaled per species).
 */
export function floraMaterial(glow = 0): FloraMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0, flatShading: true, side: THREE.DoubleSide,
  }) as FloraMaterial;
  const uGlow = { value: glow };
  mat.userData.glow = uGlow;
  mat.customProgramCacheKey = () => 'flora';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = FLORA_WIND.uTime;
    shader.uniforms.uWind = FLORA_WIND.uWind;
    shader.uniforms.uGlowI = uGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float sway;
attribute float tint;
attribute float glow;
uniform float uTime;
uniform vec3 uWind;
varying float vGlow;`)
      .replace('#include <color_vertex>', `vColor = vec4(1.0);
vColor.rgb *= color;
#ifdef USE_INSTANCING_COLOR
vColor.rgb = mix(vColor.rgb, vColor.rgb * instanceColor.rgb, tint);
#endif
vGlow = glow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  vec3 ip = instanceMatrix[3].xyz;
  float s2 = max(1e-4, dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz));
  float ph = ip.x * 0.31 + ip.z * 0.23;
  float w = sin(uTime * uWind.z + ph) + 0.35 * sin(uTime * uWind.z * 2.7 + ph * 1.7);
  vec3 wd = vec3(uWind.x, 0.0, uWind.y) * (sway * sway) * w;
  transformed += transpose(mat3(instanceMatrix)) * wd / s2;
}
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uGlowI;
varying float vGlow;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vColor.rgb * vGlow * uGlowI;`);
  };
  return mat;
}

// ---------------------------------------------------------------------------------------------------------------
// species geometry

/** Extra per-vertex attributes of a built Geo: tint mask per part (by colour key) and sway from height. */
function finish(geo: THREE.BufferGeometry, height: number, swayAmp: number, keepColor: number[] = []): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = geo.attributes.color as THREE.BufferAttribute;
  const n = pos.count;
  const sway = new Float32Array(n);
  const tint = new Float32Array(n);
  const keep = keepColor.map((h) => new THREE.Color(h));
  for (let i = 0; i < n; i++) {
    sway[i] = Math.max(0, Math.min(1, pos.getY(i) / height)) * swayAmp;
    let t = 1;
    for (const k of keep) if (Math.abs(col.getX(i) - k.r) < 1e-3 && Math.abs(col.getY(i) - k.g) < 1e-3 && Math.abs(col.getZ(i) - k.b) < 1e-3) t = 0;
    tint[i] = t;
  }
  geo.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
  geo.setAttribute('tint', new THREE.BufferAttribute(tint, 1));
  geo.deleteAttribute('recoil');
  geo.computeBoundingSphere();
  return geo;
}

/** A tapered ribbon through `pts` (x, y, z), width w0 → w1, facing up (double-sided material). */
function ribbon(pts: [number, number, number][], w0: number, w1: number): THREE.BufferGeometry {
  const verts: number[] = [];
  const side = (i: number): [number, number] => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const t0 = i / (pts.length - 1);
    const t1 = (i + 1) / (pts.length - 1);
    const wa = (w0 + (w1 - w0) * t0) / 2;
    const wb = (w0 + (w1 - w0) * t1) / 2;
    const [sa0, sa1] = side(i);
    const [sb0, sb1] = side(i + 1);
    const p = pts[i]!;
    const q = pts[i + 1]!;
    const a1 = [p[0] + sa0 * wa, p[1], p[2] + sa1 * wa];
    const a2 = [p[0] - sa0 * wa, p[1], p[2] - sa1 * wa];
    const b1 = [q[0] + sb0 * wb, q[1], q[2] + sb1 * wb];
    const b2 = [q[0] - sb0 * wb, q[1], q[2] - sb1 * wb];
    verts.push(...a1, ...a2, ...b1, ...a2, ...b2, ...b1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return g;
}

/** A blade: one triangle from a base of width w to a tip at height h leaning by (lx, lz). */
function blade(w: number, h: number, lx: number, lz: number, yaw: number): THREE.BufferGeometry {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-c * w / 2, 0, -s * w / 2, c * w / 2, 0, s * w / 2, lx, h, lz], 3));
  return g;
}

const TRUNK = 0x7a5a3e;
const TRUNK_DARK = 0x4a3626;
const LEAF = 0xffffff; // tinted by the instance colour
const DATES = 0xe08a2a;
const ROCK = 0x2a3044;

/** Date palm: curved 4-segment trunk, 7 drooping fronds, a date cluster. Height ≈ 6.5. */
export function palmGeometry(fronds = 7, withDates = true): THREE.BufferGeometry {
  const g = new Geo();
  let x = 0;
  let y = 0;
  const lean = 0.18;
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const h = 1.45;
    const r0 = 0.32 - i * 0.04;
    const r1 = r0 - 0.04;
    const cyl = new THREE.CylinderGeometry(r1, r0, h, 5, 1, true);
    g.add(cyl, { x: x + lean * 0.5, y: y + h / 2, z: 0, rz: -lean * (0.6 + i * 0.25), color: i % 2 ? TRUNK : TRUNK_DARK });
    x += lean * (0.6 + i * 0.35);
    y += h * 0.98;
  }
  const top: [number, number, number] = [x, y, 0];
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * TAU + 0.3;
    const len = 2.8 + (f % 3) * 0.35;
    const pts: [number, number, number][] = [];
    for (let k = 0; k <= 3; k++) {
      const t = k / 3;
      const r = len * t;
      pts.push([top[0] + Math.cos(a) * r, top[1] + 0.5 * t - 1.6 * t * t, top[2] + Math.sin(a) * r]);
    }
    g.add(ribbon(pts, 0.75, 0.08), { color: LEAF });
  }
  if (withDates) g.add(new THREE.IcosahedronGeometry(0.32, 0), { x: top[0] + 0.1, y: top[1] - 0.35, z: 0.15, color: DATES });
  return finish(g.build(), 7, 1.0, [TRUNK, TRUNK_DARK, DATES]);
}

/** Umbrella acacia: forked trunk, two flat canopy layers. Height ≈ 4.6. */
function acaciaGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.add(new THREE.CylinderGeometry(0.16, 0.26, 2.4, 5, 1, true), { y: 1.2, rz: 0.12, color: TRUNK_DARK });
  g.add(new THREE.CylinderGeometry(0.08, 0.14, 1.9, 4, 1, true), { x: 0.55, y: 2.9, rz: -0.55, color: TRUNK_DARK });
  g.add(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 4, 1, true), { x: -0.35, y: 2.9, rz: 0.5, color: TRUNK_DARK });
  const c1 = new THREE.IcosahedronGeometry(1, 0);
  c1.scale(2.6, 0.42, 2.2);
  g.add(c1, { x: 0.5, y: 3.95, color: LEAF });
  const c2 = new THREE.IcosahedronGeometry(1, 0);
  c2.scale(1.6, 0.34, 1.5);
  g.add(c2, { x: -0.9, y: 3.65, z: 0.6, color: LEAF });
  return finish(g.build(), 4.6, 0.32, [TRUNK_DARK]);
}

const CACTUS_RIB = 0xd8e8c0;
/** Saguaro-like cactus: column, one or two arms; bloom variant with glowing flowers. Height ≈ 3.4. */
function cactusGeometry(bloom: boolean): THREE.BufferGeometry {
  const g = new Geo();
  g.add(new THREE.CylinderGeometry(0.34, 0.4, 3.0, 6, 1, true), { y: 1.5, color: LEAF });
  g.add(new THREE.ConeGeometry(0.34, 0.45, 6, 1, true), { y: 3.22, color: LEAF });
  // arms
  g.add(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 5, 1, true), { x: 0.6, y: 1.5, rz: Math.PI / 2, color: LEAF });
  g.add(new THREE.CylinderGeometry(0.2, 0.22, 1.1, 5, 1, true), { x: 0.98, y: 2.0, color: LEAF });
  g.add(new THREE.CylinderGeometry(0.18, 0.18, 0.6, 5, 1, true), { x: -0.45, y: 2.1, rz: Math.PI / 2, color: LEAF });
  g.add(new THREE.CylinderGeometry(0.17, 0.18, 0.8, 5, 1, true), { x: -0.72, y: 2.45, color: LEAF });
  if (bloom) {
    g.add(new THREE.OctahedronGeometry(0.32, 0), { y: 3.5, color: 0xff7ad9, glow: 1 });
    g.add(new THREE.OctahedronGeometry(0.2, 0), { x: 0.98, y: 2.65, color: 0xfff0a0, glow: 1 });
    g.add(new THREE.OctahedronGeometry(0.18, 0), { x: -0.72, y: 2.9, color: 0xff9af0, glow: 1 });
  } else {
    g.add(new THREE.OctahedronGeometry(0.12, 0), { y: 3.45, color: CACTUS_RIB });
  }
  return finish(g.build(), 3.4, 0.04, [0xff7ad9, 0xfff0a0, 0xff9af0, CACTUS_RIB]);
}

/** Scrub: two squashed faceted blobs. Height ≈ 0.9. */
function scrubGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const a = new THREE.IcosahedronGeometry(0.7, 0);
  a.scale(1, 0.62, 1);
  g.add(a, { y: 0.38, color: LEAF });
  const b = new THREE.IcosahedronGeometry(0.5, 0);
  b.scale(1, 0.7, 1);
  g.add(b, { x: 0.55, y: 0.3, z: 0.25, color: LEAF });
  return finish(g.build(), 0.9, 0.22);
}

/** Tamarisk: feathery upright cones on a short stem. Height ≈ 2.2. */
function tamariskGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.add(new THREE.CylinderGeometry(0.06, 0.1, 0.7, 4, 1, true), { y: 0.35, color: TRUNK_DARK });
  g.add(new THREE.ConeGeometry(0.55, 1.6, 6, 1, true), { y: 1.35, color: LEAF });
  g.add(new THREE.ConeGeometry(0.4, 1.2, 5, 1, true), { x: 0.45, y: 1.05, z: 0.2, rz: -0.25, color: LEAF });
  g.add(new THREE.ConeGeometry(0.36, 1.1, 5, 1, true), { x: -0.4, y: 1.0, z: -0.15, rz: 0.3, color: LEAF });
  return finish(g.build(), 2.2, 0.55, [TRUNK_DARK]);
}

const CATTAIL = 0x5a3a24;
/** Reed cluster: leaning blades and two cattails. Height ≈ 1.8. */
function reedGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const h = 1.2 + (i % 3) * 0.3;
    g.add(blade(0.12, h, Math.cos(a) * 0.35, Math.sin(a) * 0.35, a + 1.2), { x: Math.cos(a) * 0.12, z: Math.sin(a) * 0.12, color: LEAF });
  }
  g.add(new THREE.OctahedronGeometry(0.09, 0).scale(1, 2.4, 1), { x: 0.15, y: 1.55, color: CATTAIL });
  g.add(new THREE.OctahedronGeometry(0.08, 0).scale(1, 2.4, 1), { x: -0.12, y: 1.35, z: 0.1, color: CATTAIL });
  return finish(g.build(), 1.8, 0.75, [CATTAIL]);
}

/** Grass tuft: four blades. Height ≈ 0.7. */
function grassGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    g.add(blade(0.18, 0.5 + (i % 2) * 0.25, Math.cos(a) * 0.22, Math.sin(a) * 0.22, a + 1.6), { color: LEAF });
  }
  return finish(g.build(), 0.7, 0.55);
}

/** Crystal cluster: a tall shard and three smaller ones leaning out of a dark stone foot, glowing. Height ≈ 1.9. */
export function crystalGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const foot = new THREE.IcosahedronGeometry(0.55, 0);
  foot.scale(1.1, 0.4, 0.9);
  g.add(foot, { y: 0.08, color: ROCK });
  const shard = (r: number, h: number, x: number, z: number, rx: number, rz: number) => {
    const a = new THREE.OctahedronGeometry(r, 0);
    a.scale(0.7, h, 0.7);
    g.add(a, { x, y: r * h * 0.8, z, rx, rz, color: LEAF, glow: 1 });
  };
  shard(0.4, 2.3, 0, 0, 0.05, 0.1);
  shard(0.28, 1.8, 0.42, 0.15, 0.2, -0.5);
  shard(0.24, 1.6, -0.36, 0.2, -0.3, 0.45);
  shard(0.2, 1.4, 0.05, -0.4, -0.5, 0.1);
  return finish(g.build(), 1.9, 0, [ROCK]);
}

/** Glow-moss: a cluster of low rounded cushions with a few brighter spore beads. */
function mossGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const spots: [number, number, number][] = [[0, 0, 0.55], [0.6, 0.25, 0.4], [-0.5, 0.3, 0.38], [0.15, -0.55, 0.42], [-0.35, -0.4, 0.3]];
  for (const [x, z, r] of spots) {
    const c = new THREE.IcosahedronGeometry(r, 0);
    c.scale(1, 0.38, 1);
    g.add(c, { x, y: r * 0.12, z, color: LEAF, glow: 0.35 });
  }
  for (let i = 0; i < 4; i++) {
    const b = new THREE.IcosahedronGeometry(0.07, 0);
    const a = i * 1.9;
    g.add(b, { x: Math.cos(a) * 0.45, y: 0.22, z: Math.sin(a) * 0.45, color: 0xe8fff4, glow: 2.5 });
  }
  return finish(g.build(), 1, 0, [0xe8fff4]);
}

const GEOMETRY: Record<FloraKind, () => THREE.BufferGeometry> = {
  palm: () => palmGeometry(), acacia: acaciaGeometry, cactus: () => cactusGeometry(false), bloomCactus: () => cactusGeometry(true),
  scrub: scrubGeometry, tamarisk: tamariskGeometry, reed: reedGeometry, grass: grassGeometry, crystal: crystalGeometry, moss: mossGeometry,
};
const SHADOWS = new Set<FloraKind>(['palm', 'acacia', 'cactus', 'bloomCactus']);

// ---------------------------------------------------------------------------------------------------------------
// placement

function mulberry(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Entry = NonNullable<Look['props']['flora']>[number];

/** Candidate point for an entry, or null when this draw is rejected. */
function candidate(map: MapDef, look: Look, e: Entry, r: Rand, box: { minX: number; maxX: number; minZ: number; maxZ: number }): [number, number] | null {
  const W = look.terrain.water;
  const edgeX = Math.max(-map.bounds.min.x, map.bounds.max.x) + 2;
  const edgeZ = Math.max(-map.bounds.min.z, map.bounds.max.z) + 2;
  let x: number;
  let z: number;
  switch (e.where) {
    case 'patches': {
      const ps = look.terrain.green?.patches ?? [];
      if (ps.length === 0) return null;
      // area-weighted patch pick
      let total = 0;
      for (const p of ps) total += p[2] * p[2];
      let k = r() * total;
      let pick = ps[0]!;
      for (const p of ps) { k -= p[2] * p[2]; if (k <= 0) { pick = p; break; } }
      const a = r() * TAU;
      const d = Math.sqrt(r()) * pick[2];
      x = pick[0] + Math.cos(a) * d;
      z = pick[1] + Math.sin(a) * d;
      break;
    }
    case 'edge': {
      const a = r() * TAU;
      const rad = 1.0 + r() * 0.45;
      x = Math.cos(a) * edgeX * 1.08 * rad;
      z = Math.sin(a) * edgeZ * 1.12 * rad;
      break;
    }
    default:
      x = box.minX - 10 + r() * (box.maxX - box.minX + 20);
      z = box.minZ - 10 + r() * (box.maxZ - box.minZ + 20);
  }
  const reed = e.kind === 'reed';
  if (!clearOf(map, x, z, reed ? 0 : e.kind === 'grass' || e.kind === 'moss' ? 0.2 : 0.8, false)) return null;
  const wet = wetDistance(W, x, z);
  if (wet < (reed ? -1.2 : 0.6)) return null;
  if (e.where === 'water') {
    const d = waterAt(W, x, z).d;
    const reach = reed ? 2.4 : e.kind === 'palm' ? 7 : 5;
    if (d > reach || d < (reed ? -1.2 : 0.6)) return null;
  } else if (e.where === 'lanes') {
    const ld = laneDistance(map, { x, z });
    if (ld < 6 || ld > 10.5) return null;
  }
  // mud beds stay bare (the flood scours them)
  if (W && waterAt(W, x, z).mud && waterAt(W, x, z).d < 0.5 && !reed) return null;
  return [x, z];
}

export interface FloraOpts {
  /** QualityPreset.flora (desktop 1, mobile-high 0.6, mobile-low 0.35). */
  density?: number;
}

/** Instanced vegetation of a map (empty group for looks without flora). */
export function buildFlora(map: MapDef, opts: FloraOpts = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = 'flora';
  const look = lookOf(map);
  const list = look.props.flora;
  if (!list || list.length === 0) return group;
  const density = opts.density ?? 1;
  const low = density <= 0.4;
  const pb = playBoxOf(map);
  const box = { minX: pb.minX, maxX: pb.maxX, minZ: pb.minZ, maxZ: pb.maxZ };
  const grassBox = { minX: pb.minX - 6, maxX: pb.maxX + 6, minZ: pb.minZ - 6, maxZ: pb.maxZ + 6 };
  // one mesh per species: entries of the same kind share it
  const byKind = new Map<FloraKind, Entry[]>();
  for (const e of list) byKind.set(e.kind, [...(byKind.get(e.kind) ?? []), e]);
  let salt = 0;
  for (const [kind, entries] of byKind) {
    const counts = entries.map((e) => Math.round(e.count * density * (kind === 'grass' && low ? 0.7 : 1)));
    const total = counts.reduce((a, b) => a + b, 0);
    if (total <= 0) continue;
    const geo = GEOMETRY[kind]();
    const mat = floraMaterial(entries[0]!.glow ?? 0);
    if (kind === 'crystal' || kind === 'moss') { mat.roughness = 0.35; mat.metalness = 0.1; }
    const mesh = new THREE.InstancedMesh(geo, mat, total);
    mesh.name = `flora-${kind}`;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eul = new THREE.Euler();
    const sc = new THREE.Vector3();
    const v = new THREE.Vector3();
    const col = new THREE.Color();
    let k = 0;
    entries.forEach((e, ei) => {
      const r = mulberry((map.terrainSeed ^ 0x9e3779b9) + (salt += 7919) + ei);
      let placed = 0;
      let guard = 0;
      while (placed < counts[ei]! && guard++ < counts[ei]! * 40) {
        const c = candidate(map, look, e, r, kind === 'grass' ? grassBox : box);
        if (!c) continue;
        if (kind === 'grass' && (c[0] < grassBox.minX || c[0] > grassBox.maxX || c[1] < grassBox.minZ || c[1] > grassBox.maxZ)) continue;
        const s = e.scale[0] + r() * (e.scale[1] - e.scale[0]);
        const tilt = kind === 'reed' || kind === 'grass' ? 0.18 : kind === 'crystal' ? 0.35 : kind === 'palm' ? 0.05 : 0.03;
        eul.set((r() - 0.5) * tilt, r() * TAU, (r() - 0.5) * tilt);
        q.setFromEuler(eul);
        sc.set(s, s * (kind === 'palm' ? 0.9 + r() * 0.25 : 1), s);
        v.set(c[0], groundHeight(c[0], c[1]) - (kind === 'moss' ? 0 : 0.05), c[1]);
        m.compose(v, q, sc);
        mesh.setMatrixAt(k, m);
        col.setHex(e.colors[Math.floor(r() * e.colors.length)]!).multiplyScalar(0.88 + r() * 0.24);
        mesh.setColorAt(k, col);
        k++;
        placed++;
      }
    });
    mesh.count = k;
    mesh.castShadow = SHADOWS.has(kind);
    mesh.receiveShadow = false;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

/** Triangle count of a flora group at its current instance counts (perf budget checks). */
export function floraTriangles(group: THREE.Object3D): number {
  let n = 0;
  group.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh) return;
    n += (im.geometry.attributes.position!.count / 3) * im.count;
  });
  return n;
}

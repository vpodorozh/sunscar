// Sand Colossus render model (PHASE3 §P3-E). A four-legged walker-fortress: a sandstone-and-brass keep on spider legs
// whose knees rise above the hull, a glowing red bridge slit, twin pod mortars on its back and a molten core in its
// chest. Silhouette: by far the tallest thing on the field (about three walkers high), readable at any zoom.
// Parts (one draw call per batch):
//   legs     four animated legs (diagonal gait, lift on the forward swing; stun freezes them)
//   plates   the three armour plates (front, left flank, right flank) in three looks by plate HP: intact, cracked
//            (glowing fractures), failing (shattered, flickering). A broken plate is gone and leaves its red socket.
//   core     the chest core: a dim ember while plated, a pulsing white-hot heart once every plate is off
//   halo     additive glow around the exposed core
//   corpse   the death collapse (colossusCollapse, called by fx/kinds/colossus.ts): the legs buckle outward, the keep
//            drops, pitches forward and sinks into the sand, glowing hotter as it goes.
import * as THREE from 'three';
import { COLOSSUS_CYCLE } from '../../../sim/data/enemies/colossus';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel, EnemyParts } from '../types';
import { K, PartBatch, energyMaterial, paint } from './p3cKit';

const CAP = 8;
const SCALE = 1.45;
const SANDSTONE = 0x5a4331;
const SANDDARK = 0x33251c;
const BRASS = 0xc79a4a;
const PLATE = 0xa08660;
const MOLTEN = 0xff5a1f;

/** Hip anchors (model space) and leg yaw: legs point outward (+x local), left legs are rotated by π. */
const HIP_Y = 6.2;
const HIPS: { x: number; z: number; side: 1 | -1; phase: number }[] = [
  { x: 2.6, z: 2.3, side: 1, phase: 0 },
  { x: -2.6, z: 2.3, side: -1, phase: Math.PI },
  { x: 2.6, z: -2.3, side: 1, phase: Math.PI },
  { x: -2.6, z: -2.3, side: -1, phase: 0 },
];

/**
 * Armour plate slots (model space, before SCALE): centre, yaw of the plate's outward normal, size, and a backward lean
 * (sloped armour) so the plates face the high gameplay camera as much as the lanes.
 */
export const COLOSSUS_PLATES: { x: number; y: number; z: number; ry: number; w: number; h: number; lean: number }[] = [
  { x: 0, y: 8.1, z: 4.0, ry: 0, w: 4.8, h: 4.0, lean: 0.55 }, // front: covers the core
  { x: 3.45, y: 8.3, z: -0.2, ry: Math.PI / 2, w: 6.2, h: 3.6, lean: 0.6 }, // left flank (+x)
  { x: -3.45, y: 8.3, z: -0.2, ry: -Math.PI / 2, w: 6.2, h: 3.6, lean: 0.6 }, // right flank (-x)
];
/** Core centre (model space). */
export const COLOSSUS_CORE = { x: 0, y: 7.7, z: 3.3 };
/** Pod mortar muzzles (model space). */
export const COLOSSUS_MORTARS = [{ x: 1.1, y: 12.2, z: -3.2 }, { x: -1.1, y: 12.2, z: -3.2 }];
/** Model scale (fx converts model-space anchors with it). */
export const COLOSSUS_SCALE = SCALE;
/** Height of the health bar above the ground (world units). */
export const COLOSSUS_BAR_Y = 20;

// ---------------------------------------------------------------- geometry

function hullGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  // belly and keep
  g.wedge(5.6, 1.4, 1.0, 6.4, { y: 5.4, color: SANDDARK });
  g.box(6.2, 3.2, 7.2, { y: 7.8, color: SANDSTONE });
  g.box(6.5, 0.35, 7.5, { y: 9.5, color: BRASS });
  g.box(6.5, 0.3, 7.5, { y: 6.1, color: BRASS });
  // hip housings
  for (const h of HIPS) g.box(1.5, 1.5, 1.5, { x: h.x * 0.92, y: HIP_Y, z: h.z, color: P.metal });
  // red sockets under the plates (visible once a plate is off)
  g.box(3.8, 2.8, 0.2, { y: 7.7, z: 3.62, color: P.seam, glow: 0.9 });
  for (const side of [1, -1]) {
    g.box(0.2, 2.5, 5.0, { x: side * 3.12, y: 7.9, z: -0.2, color: P.seam, glow: 0.8 });
    for (let i = 0; i < 3; i++) g.box(0.24, 0.16, 4.2, { x: side * 3.14, y: 7.0 + i * 0.9, z: -0.2, color: 0x2a1418 });
  }
  // core housing ring
  g.torus(1.35, 0.22, { y: 7.7, z: 3.55, rx: Math.PI / 2, color: BRASS }, 14);
  // upper keep / bridge
  g.box(4.0, 2.4, 4.2, { y: 10.8, z: -0.6, color: SANDSTONE });
  g.wedge(4.2, 1.0, 0.4, 4.4, { y: 12.0, z: -0.6, color: SANDDARK });
  g.box(3.0, 0.32, 0.2, { y: 11.2, z: 1.56, color: P.seam, glow: 1.3 }); // bridge slit
  g.box(1.2, 0.5, 0.3, { y: 11.9, z: 1.45, color: P.metal });
  // battlements
  for (let i = -2; i <= 2; i++) {
    g.box(0.7, 0.7, 0.7, { x: i * 1.35, y: 9.95, z: 3.35, color: SANDSTONE });
    g.box(0.7, 0.7, 0.7, { x: i * 1.35, y: 9.95, z: -3.35, color: SANDSTONE });
  }
  // glowing vents on the deck and a beacon on the bridge (the keep reads from the high camera too)
  for (let i = 0; i < 3; i++) g.box(1.1, 0.12, 0.3, { x: -2.2 + i * 2.2, y: 9.72, z: 2.4, color: P.seam, glow: 1.2 });
  for (const side of [1, -1]) g.box(0.3, 0.12, 2.4, { x: side * 2.6, y: 9.72, z: -0.8, color: P.seam, glow: 1.0 });
  g.cyl(0.35, 0.5, 0.9, 8, { y: 12.9, z: -0.6, color: P.metal });
  g.sphere(0.42, { y: 13.5, z: -0.6, color: P.seam, glow: 2.2 }, 1);
  // pod mortars on the back
  for (const m of COLOSSUS_MORTARS) {
    g.tube(0.55, 2.6, 8, { x: m.x, y: m.y - 1.7, z: m.z - 0.6, rx: -1.05, color: P.metal }, 0.65);
    g.torus(0.58, 0.12, { x: m.x, y: m.y, z: m.z, rx: 0.5, color: MOLTEN, glow: 1.2 }, 10);
  }
  g.box(3.2, 1.4, 1.6, { y: 10.2, z: -3.4, color: P.dark }); // pod magazine
  // banners of torn cloth hanging off the flanks
  for (const side of [1, -1]) g.box(0.06, 2.6, 1.0, { x: side * 2.1, y: 8.4, z: -3.75, color: 0x7a2a22 });
  return g.build();
}

function legGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const kx = 2.3, ky = 1.5; // knee relative to the hip
  const fx = 3.2, fy = -HIP_Y; // foot relative to the hip
  g.sphere(0.75, { color: P.metal }, 0);
  const tl = Math.hypot(kx, ky);
  g.box(tl, 0.8, 0.9, { x: kx / 2, y: ky / 2, rz: Math.atan2(ky, kx), color: SANDDARK });
  g.box(tl * 0.8, 0.2, 0.95, { x: kx / 2, y: ky / 2 + 0.42, rz: Math.atan2(ky, kx), color: BRASS });
  g.sphere(0.7, { x: kx, y: ky, color: P.metal }, 0);
  g.box(0.35, 0.35, 0.4, { x: kx + 0.2, y: ky + 0.6, color: P.seam, glow: 1.1 }); // knee lamp
  const sx = fx - kx, sy = fy - ky;
  const sl = Math.hypot(sx, sy);
  const ang = Math.atan2(-sx, -sy); // tilt of the shin from vertical
  g.box(0.85, sl, 0.95, { x: kx + sx / 2, y: ky + sy / 2, rz: ang, color: SANDSTONE });
  g.box(1.05, sl * 0.45, 1.1, { x: kx + sx * 0.3, y: ky + sy * 0.3, rz: ang, color: PLATE }); // greave
  g.box(0.12, sl * 0.4, 0.12, { x: kx + sx * 0.3 + 0.55, y: ky + sy * 0.3, z: 0.0, rz: ang, color: P.seam, glow: 0.8 });
  g.cyl(0.6, 1.0, 0.6, 8, { x: fx, y: fy + 0.3, color: P.metal }); // foot
  for (let i = 0; i < 3; i++) { // claws
    const a = (i - 1) * 0.9;
    g.box(0.3, 0.25, 1.0, { x: fx + Math.sin(a) * 0.9, y: fy + 0.12, z: Math.cos(a) * 0.9, ry: a, color: P.dark });
  }
  return g.build();
}

/** Armour slab (1 × 1 footprint, scaled per slot): bevelled face, brass rim, rivets; `cracks` 0 | 1 | 2. */
function plateGeometry(cracks: 0 | 1 | 2): THREE.BufferGeometry {
  const g = new Geo();
  const tone = cracks === 2 ? 0x7e6a50 : cracks === 1 ? 0x958062 : PLATE;
  g.box(1, 1, 0.14, { z: 0.07, color: tone });
  g.box(0.86, 0.84, 0.1, { z: 0.17, color: tone });
  g.box(1.02, 0.07, 0.18, { y: 0.48, z: 0.1, color: BRASS });
  g.box(1.02, 0.07, 0.18, { y: -0.48, z: 0.1, color: BRASS });
  g.box(0.5, 0.05, 0.05, { y: 0.3, z: 0.23, color: BRASS }); // sigil bar
  g.box(0.16, 0.16, 0.04, { y: 0.0, z: 0.235, rz: Math.PI / 4, color: cracks === 2 ? MOLTEN : 0xffb347, glow: cracks === 2 ? 2 : 0.9 }); // sigil gem
  for (const [x, y] of [[-0.42, 0.38], [0.42, 0.38], [-0.42, -0.38], [0.42, -0.38]] as const) g.box(0.07, 0.07, 0.06, { x, y, z: 0.24, color: BRASS });
  if (cracks >= 1) { // glowing fractures
    g.box(0.5, 0.035, 0.03, { x: -0.12, y: 0.08, z: 0.235, rz: 0.55, color: MOLTEN, glow: 1.6 });
    g.box(0.34, 0.035, 0.03, { x: 0.16, y: -0.14, z: 0.235, rz: -0.35, color: MOLTEN, glow: 1.6 });
    g.box(0.28, 0.03, 0.03, { x: 0.2, y: 0.22, z: 0.235, rz: 1.1, color: MOLTEN, glow: 1.4 });
  }
  if (cracks >= 2) { // failing: wide fractures, a missing chunk, bent rim
    g.box(0.75, 0.06, 0.03, { x: 0.02, y: -0.02, z: 0.24, rz: -0.75, color: MOLTEN, glow: 2.2 });
    g.box(0.6, 0.06, 0.03, { x: -0.05, y: -0.3, z: 0.24, rz: 0.25, color: MOLTEN, glow: 2.2 });
    g.box(0.22, 0.2, 0.05, { x: 0.33, y: 0.28, z: 0.23, color: 0x2a1418, glow: 0.4 });
    g.box(0.3, 0.05, 0.03, { x: -0.3, y: 0.32, z: 0.24, rz: 1.3, color: MOLTEN, glow: 2 });
  }
  return g.build();
}

function coreGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.sphere(1.0, { color: MOLTEN, glow: 1.4 }, 1);
  g.torus(1.05, 0.08, { rx: Math.PI / 2, color: 0xffd9a0, glow: 2 }, 14);
  return g.build();
}

function haloGeometry(): THREE.BufferGeometry {
  const list = [
    paint(new THREE.IcosahedronGeometry(1.6, 1), MOLTEN, 0.35),
    paint(new THREE.IcosahedronGeometry(2.4, 1), 0xff2e1a, 0.14),
  ];
  let n = 0;
  for (const x of list) n += x.attributes.position!.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const x of list) {
    pos.set(x.attributes.position!.array as Float32Array, o * 3);
    col.set(x.attributes.color!.array as Float32Array, o * 3);
    o += x.attributes.position!.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// ---------------------------------------------------------------- collapse registry (render thread only)

interface Corpse { x: number; z: number; yaw: number; t0: number }
const corpses: Corpse[] = [];
/** Seconds the collapse lasts (fx/kinds/colossus.ts times its chain to it). */
export const COLLAPSE = { buckle: 1.7, fall: 2.5, sink: 5.5 };

/** Start the death collapse of a colossus at (x, z) facing `yaw` (called from fx/kinds/colossus.ts). */
export function colossusCollapse(x: number, z: number, yaw: number): void {
  if (corpses.length >= CAP) corpses.shift();
  corpses.push({ x, z, yaw, t0: performance.now() / 1000 });
}

/** True while a collapse is playing (the victory screen waits for it). */
export function colossusFinaleHold(): boolean {
  const now = performance.now() / 1000;
  return corpses.some((c) => now - c.t0 < COLLAPSE.sink);
}

// ---------------------------------------------------------------- parts

const ease = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const mx = new THREE.Matrix4();
const mLeg = new THREE.Matrix4();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const one = new THREE.Vector3(1, 1, 1);
const col = new THREE.Color();

/** Leg i matrix = body × hip × yaw(side) × pitch(swing) × roll(lift). */
function legMatrix(body: THREE.Matrix4, i: number, swing: number, lift: number, out: THREE.Matrix4): THREE.Matrix4 {
  const h = HIPS[i]!;
  qa.setFromAxisAngle(Y, h.side > 0 ? 0 : Math.PI);
  qb.setFromAxisAngle(Z, lift);
  const qs = new THREE.Quaternion().setFromAxisAngle(X, swing * h.side);
  qa.multiply(qs).multiply(qb);
  K.p.set(h.x, HIP_Y, h.z);
  mLeg.compose(K.p, qa, one);
  return out.multiplyMatrices(body, mLeg);
}

function colossusParts(scene: THREE.Scene, material: THREE.Material): EnemyParts {
  const legs = new PartBatch(scene, legGeometry(), material, CAP * 4 * 2, { shadow: true });
  const plates = [0, 1, 2].map((c) => new PartBatch(scene, plateGeometry(c as 0 | 1 | 2), material, CAP * 3, { shadow: true }));
  const core = new PartBatch(scene, coreGeometry(), material, CAP);
  const halo = new PartBatch(scene, haloGeometry(), energyMaterial(), CAP, { flash: false, order: 13 });
  const hull = new PartBatch(scene, hullGeometry(), material, CAP, { shadow: true });
  const seen = new Map<number, { hp: number[]; hitT: number[] }>();
  let frame = 0;

  const drawCorpses = (): void => {
    const now = performance.now() / 1000;
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i]!;
      const t = now - c.t0;
      if (t > COLLAPSE.sink) { corpses.splice(i, 1); continue; }
      const buckle = ease(clamp01(t / COLLAPSE.buckle));
      const fall = clamp01((t - COLLAPSE.buckle * 0.6) / (COLLAPSE.fall - COLLAPSE.buckle * 0.6));
      const drop = fall * fall * 4.6; // accelerating drop onto the splayed legs
      const sink = clamp01((t - COLLAPSE.fall - 0.6) / (COLLAPSE.sink - COLLAPSE.fall - 0.6));
      const shake = (1 - fall) * 0.12;
      K.p.set(c.x + Math.sin(t * 47) * shake, -drop - sink * sink * 9, c.z + Math.cos(t * 53) * shake);
      qa.setFromAxisAngle(Y, c.yaw);
      qb.setFromAxisAngle(X, buckle * 0.12 + fall * 0.32); // pitches forward onto its face
      qa.multiply(qb);
      qb.setFromAxisAngle(Z, Math.sin(t * 1.3) * 0.06 + fall * 0.08);
      qa.multiply(qb);
      K.s.setScalar(SCALE);
      mx.compose(K.p, qa, K.s);
      const glow = 0.05 + buckle * 0.1 + fall * 0.12 + Math.abs(Math.sin(t * 38)) * 0.08 * (1 - sink);
      col.setRGB(1, 0.62 - fall * 0.25, 0.5 - fall * 0.25); // heating up: the keep reddens as it falls
      hull.add(mx, col, glow);
      for (let k = 0; k < 4; k++) {
        const lift = 0.15 + buckle * 0.55 + fall * 0.5 + (k % 2) * 0.1; // knees splay outward and up
        const swing = Math.sin(k * 2.1) * 0.25 * buckle;
        legs.add(legMatrix(mx, k, swing, lift, K.m), col, glow * 0.8);
      }
      core.add(K.m.multiplyMatrices(mx, K.m2.makeTranslation(COLOSSUS_CORE.x, COLOSSUS_CORE.y, COLOSSUS_CORE.z)), col.setRGB(1, 1, 1), t < COLLAPSE.fall + 0.45 ? 0.6 + Math.abs(Math.sin(t * 20)) * 0.4 : 0);
    }
  };

  return {
    begin() {
      frame++;
      legs.begin(); core.begin(); halo.begin(); hull.begin();
      for (const p of plates) p.begin();
      if (frame % 120 === 0 && seen.size > 16) seen.clear();
    },
    put(e, body, color, flash, time) {
      const d = e.data;
      const stunned = e.stunT > 0;
      const slowK = stunned ? 0 : 1 - e.slow * 0.6;
      const ph = (time * slowK + e.id * 1.7) * 1.25; // same phase as the body bob (enemyViews)
      // legs: diagonal pairs, lift on the forward swing
      for (let i = 0; i < 4; i++) {
        const a = ph + HIPS[i]!.phase;
        const swing = Math.sin(a) * 0.2;
        const lift = 0.02 + Math.max(0, Math.cos(a)) * 0.16;
        legs.add(legMatrix(body, i, swing, lift, K.m), color, flash);
      }
      // plates
      const pm = d?.pm ?? 1;
      let st = seen.get(e.id);
      if (!st) { st = { hp: [pm, pm, pm], hitT: [-1, -1, -1] }; seen.set(e.id, st); }
      let left = 0;
      for (let i = 0; i < COLOSSUS_CYCLE.plates; i++) {
        const hp = d?.[`p${i}`] ?? 0;
        if (hp < st.hp[i]! - 1e-6) st.hitT[i] = time;
        st.hp[i] = hp;
        if (hp <= 0) continue;
        left++;
        const frac = hp / pm;
        const look = frac > 0.66 ? 0 : frac > 0.33 ? 1 : 2;
        const slot = COLOSSUS_PLATES[i]!;
        const hit = st.hitT[i]! >= 0 ? Math.max(0, 1 - (time - st.hitT[i]!) / 0.12) : 0;
        const jitter = look === 2 ? Math.sin(time * 41 + i) * 0.03 : 0;
        qa.setFromAxisAngle(Y, slot.ry);
        qb.setFromAxisAngle(X, -slot.lean);
        qa.multiply(qb);
        qb.setFromAxisAngle(Z, jitter);
        qa.multiply(qb);
        K.p.set(slot.x, slot.y, slot.z);
        K.s.set(slot.w, slot.h, 1.3);
        K.m2.compose(K.p, qa, K.s);
        K.m.multiplyMatrices(body, K.m2);
        // P3-F: soft flashes only; under sustained fire (every turret on one target) brighter values kept the plates
        // permanently white, which read as washed out in the darker Twin Maw light. The molten cracks carry "failing".
        const failing = look === 2 ? 0.06 + 0.08 * Math.abs(Math.sin(time * 17 + i * 2)) : 0;
        plates[look]!.add(K.m, color, Math.max(flash * 0.5, hit * 0.12, failing));
      }
      // core: ember behind the plates, white-hot heart once exposed
      const exposed = left === 0;
      const pulse = 0.5 + 0.5 * Math.sin(time * (exposed ? 9 : 3) + e.id);
      const cs = exposed ? 1.0 + pulse * 0.12 : 0.9;
      K.m2.compose(K.p.set(COLOSSUS_CORE.x, COLOSSUS_CORE.y, COLOSSUS_CORE.z + (exposed ? 0.35 : 0)), qa.identity(), K.s.setScalar(cs));
      K.m.multiplyMatrices(body, K.m2);
      core.add(K.m, col.setRGB(1, 1, 1), exposed ? 0.15 + pulse * 0.35 : 0.02 + (3 - left) * 0.06);
      if (exposed || left === 1) {
        const k = exposed ? 0.8 + pulse * 0.9 : 0.25 + pulse * 0.2;
        K.m2.compose(K.p, qa.identity(), K.s.setScalar(exposed ? 1 + pulse * 0.25 : 0.8));
        K.m.multiplyMatrices(body, K.m2);
        halo.add(K.m, col.setRGB(k, k, k));
      }
    },
    end() {
      drawCorpses();
      legs.end(); core.end(); halo.end(); hull.end();
      for (const p of plates) p.end();
    },
  };
}

export const COLOSSUS_MODEL: EnemyModel = {
  geometry: hullGeometry,
  tint: 0xd6c8b8,
  scale: SCALE,
  bob: (ph) => Math.abs(Math.sin(ph * 1.25)) * 0.28, // each footfall lifts the keep a little
  parts: colossusParts,
};

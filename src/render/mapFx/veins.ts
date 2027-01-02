// Veinfall vein view (CAMPAIGN §3.3). OWNER: package D. Each vein pad sits at the head of a glowing Solite seam that
// runs into the open rock beside it: a soft amber strip on the ground with a row of crystals standing in it. The seam's glow and
// the number of lit crystals follow the vein's reserve (`left / reserve`); mined crystals turn to dark stubs, a spent
// vein goes dark. The pad rim carries a 10-pip amber gauge. Payout sparks and the crack are fx (fx/mech.ts).
// Four draw calls (lit crystals, dead stubs, seam strips, rim pips), all instanced; never thinned (mechanic state).
import * as THREE from 'three';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { buildPath, pointAt } from '../../sim/path';
import { groundHeight } from '../terrain';
import type { MapFxContext, MapFxView } from './index';

type VeinSt = Extract<MechState, { kind: 'veins' }>;
const PIPS = 10;
/** Crystals per seam (desktop / low quality). */
const CRYSTALS = { hi: 8, low: 5 };
/** Seam geometry: starts `from` past the pad centre along the outward direction, `len` long, `w` wide. */
const SEAM = { from: 2.4, len: 6.5, w: 1.7 };

/** Deterministic 0..1 hash (placement jitter). */
const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Soft seam glow: a bright jagged core line fading to black at the edges and the far end (additive, so black = none). */
function seamTexture(): THREE.DataTexture {
  const W = 32, H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const wob = Math.sin(v * 19) * 0.12 + Math.sin(v * 41 + 1.3) * 0.06; // the crack wanders
    const along = Math.sin(Math.PI * Math.min(1, v * 1.15)) ** 0.6;
    for (let x = 0; x < W; x++) {
      const u = (x / (W - 1)) * 2 - 1 - wob;
      const core = Math.exp(-(u * u) / 0.012);
      const halo = Math.exp(-(u * u) / 0.18) * 0.45;
      const k = Math.min(1, (core + halo) * along);
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(k * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function buildVeinsView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'veins') throw new Error('veins view on a non-vein map');
  const group = new THREE.Group();
  group.name = 'mapfx-veins';
  const n = def.pads.length;
  const per = ctx.lowQuality ? CRYSTALS.low : CRYSTALS.hi;

  // seam direction per vein pad: of 24 directions, the one whose seam keeps the most room from lanes and other pads
  const paths = map.groundLanes.map((id) => buildPath(map.lanes[id]!));
  const lanePts = paths.flatMap((p) => Array.from({ length: Math.floor(p.length) + 1 }, (_, d) => pointAt(p, d)));
  const room = (x: number, z: number, self: number): number => {
    let r = Infinity;
    for (const q of lanePts) r = Math.min(r, Math.hypot(q.x - x, q.z - z) - map.laneWidth / 2);
    map.pads.forEach((o, j) => { if (j !== self) r = Math.min(r, Math.hypot(o.x - x, o.z - z) - 2.2); });
    if (x > map.fortress.min.x - 2 && Math.abs(z) < map.fortress.max.z + 2) r = -1;
    return r;
  };
  const seams = def.pads.map((pid) => {
    const pad = map.pads[pid]!;
    let best = 0;
    let bestR = -Infinity;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a);
      let r = Infinity;
      for (let t = SEAM.from; t <= SEAM.from + SEAM.len; t += 1) r = Math.min(r, room(pad.x + dx * t, pad.z + dz * t, pid));
      if (r > bestR + 1e-6) { bestR = r; best = a; }
    }
    const dx = Math.cos(best), dz = Math.sin(best);
    return { pad, dx, dz, yaw: Math.atan2(dx, dz) };
  });

  const shard = new THREE.OctahedronGeometry(0.5, 0);
  shard.scale(0.62, 2.4, 0.62);
  shard.translate(0, 0.9, 0);
  const lit = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({
    color: 0xffb43c, emissive: 0xff8a1c, emissiveIntensity: 1.25, roughness: 0.35, metalness: 0.1, flatShading: true,
  }), n * per);
  const dead = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ color: 0x3a2620, roughness: 0.9, flatShading: true }), n * per);
  lit.castShadow = true;
  dead.castShadow = true;
  const stripGeo = new THREE.PlaneGeometry(1, 1);
  stripGeo.rotateX(-Math.PI / 2);
  const strips = new THREE.InstancedMesh(stripGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff, map: seamTexture(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }), n);
  strips.renderOrder = 1;
  const pipGeo = new THREE.OctahedronGeometry(0.2, 0);
  pipGeo.scale(1.1, 0.45, 0.65);
  const pips = new THREE.InstancedMesh(pipGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n * PIPS);
  for (const m of [lit, dead, strips, pips]) m.frustumCulled = false;
  group.add(strips, dead, lit, pips);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const amber = new THREE.Color(0xffb43c);
  const spent = new THREE.Color(0x24140e);
  const dim = new THREE.Color(0x3a2418);

  // static placement: crystal k of seam i stands at `SEAM.from + len × (k + 0.5) / per` along the seam, jittered
  const slots = seams.flatMap((sm, i) => Array.from({ length: per }, (_, k) => {
    const along = SEAM.from + 0.6 + (SEAM.len - 1.0) * (k + 0.5) / per;
    const side = (hash(i * 31 + k) - 0.5) * SEAM.w * 0.9;
    const x = sm.pad.x + sm.dx * along - sm.dz * side;
    const z = sm.pad.z + sm.dz * along + sm.dx * side;
    const h = 0.75 + 0.6 * hash(i * 17 + k * 7) * (1 - k / per * 0.5);
    const lean = (hash(i * 5 + k * 13) - 0.5) * 0.7;
    return { x, z, y: groundHeight(x, z) - 0.05, h, yaw: hash(i + k * 3) * Math.PI * 2, lean };
  }));
  for (let i = 0; i < n; i++) {
    const sm = seams[i]!;
    const cx = sm.pad.x + sm.dx * (SEAM.from + SEAM.len / 2);
    const cz = sm.pad.z + sm.dz * (SEAM.from + SEAM.len / 2);
    q.setFromAxisAngle(up, sm.yaw);
    m4.compose(v.set(cx, Math.max(groundHeight(cx, cz), 0) + 0.3, cz), q, sc.set(SEAM.w * 1.6, 1, SEAM.len + 1.4));
    strips.setMatrixAt(i, m4);
    for (let k = 0; k < PIPS; k++) {
      const a = -Math.PI / 2 + (k - (PIPS - 1) / 2) * 0.3 + Math.PI; // the gauge arc faces away from the camera's north
      v.set(sm.pad.x + Math.cos(a) * 2.05, 0.42, sm.pad.z + Math.sin(a) * 2.05);
      q.setFromAxisAngle(up, -a);
      m4.compose(v, q, sc.setScalar(1));
      pips.setMatrixAt(i * PIPS + k, m4);
    }
  }
  strips.instanceMatrix.needsUpdate = true;
  pips.instanceMatrix.needsUpdate = true;

  const last = new Array<number>(n).fill(-1);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tilt = new THREE.Quaternion();
  const ax = new THREE.Vector3(1, 0, 0);

  return {
    object: group,
    sync(s: GameState, _dt: number, time: number) {
      const st = s.mech as VeinSt | undefined;
      if (!st || st.kind !== 'veins') return;
      let moved = false;
      for (let i = 0; i < n; i++) {
        const frac = Math.max(0, Math.min(1, (Number(st.left[i]) || 0) / def.reserve));
        // the strip breathes while the vein is rich (static with reduced motion)
        const breathe = ctx.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(time * 1.8 + i * 1.3);
        strips.setColorAt(i, frac > 0 ? col.copy(amber).multiplyScalar((0.4 + 1.4 * frac) * breathe) : spent);
        const key = Math.ceil(frac * per * PIPS);
        if (key === last[i]) continue;
        last[i] = key;
        moved = true;
        const litN = Math.ceil(frac * per);
        for (let k = 0; k < per; k++) {
          const sl = slots[i * per + k]!;
          q.setFromAxisAngle(up, sl.yaw).multiply(tilt.setFromAxisAngle(ax, sl.lean));
          // the crystals nearest the pad are mined first
          const alive = k >= per - litN;
          m4.compose(v.set(sl.x, sl.y, sl.z), q, sc.set(1, alive ? sl.h : sl.h * 0.32, 1));
          lit.setMatrixAt(i * per + k, alive ? m4 : zero);
          dead.setMatrixAt(i * per + k, alive ? zero : m4);
        }
        const on = Math.ceil(frac * PIPS);
        for (let k = 0; k < PIPS; k++) pips.setColorAt(i * PIPS + k, k < on ? col.copy(amber).multiplyScalar(1.5) : dim);
      }
      if (strips.instanceColor) strips.instanceColor.needsUpdate = true;
      if (moved) {
        lit.instanceMatrix.needsUpdate = true;
        dead.instanceMatrix.needsUpdate = true;
        if (pips.instanceColor) pips.instanceColor.needsUpdate = true;
      }
    },
  };
}

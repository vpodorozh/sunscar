// MAPS2 §2.5 Mirage Hollow view: a date palm beside every grove pad (toward the water) that grows with the pad's
// stage (height 0.35 → 1.0, a glowing date cluster at stage 5), a green inner rim ring with five leaf pips (lit =
// stage), a knee-high sapling and a soft pulse on empty grove pads, and ripple rings under enemies wading a ford.
import * as THREE from 'three';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { floraMaterial, palmGeometry } from '../flora';
import { lookOf } from '../looks';
import { groundHeight } from '../terrain';
import { wetDistance } from '../waterShape';
import type { MapFxContext, MapFxView } from './index';

type GroveSt = Extract<MechState, { kind: 'grove' }>;
const PIPS = 5;
const POP = 0.35;
const WITHER = 0.6;

export function buildGroveView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'grove') throw new Error('grove view on a non-grove map');
  const group = new THREE.Group();
  group.name = 'mapfx-grove';
  const look = lookOf(map);
  const n = def.pads.length;
  // palm spot: 3.2 from the pad toward the nearest water (best of 16 directions)
  const spots = def.pads.map((pid) => {
    const pad = map.pads[pid]!;
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const d = wetDistance(look.terrain.water, pad.x + Math.cos(a) * 3.6, pad.z + Math.sin(a) * 3.6);
      if (d < bestD) { bestD = d; best = a; }
    }
    const x = pad.x + Math.cos(best) * 3.2;
    const z = pad.z + Math.sin(best) * 3.2;
    return { x, z, y: groundHeight(x, z), yaw: best * 7.31 };
  });

  const palmMat = floraMaterial(0);
  const palms = new THREE.InstancedMesh(palmGeometry(9, false), palmMat, n);
  palms.castShadow = true;
  const dateGeo = new THREE.IcosahedronGeometry(0.42, 0);
  const dates = new THREE.InstancedMesh(dateGeo, new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a18, emissiveIntensity: 1.6, roughness: 0.5, flatShading: true }), n);
  const ringGeo = new THREE.TorusGeometry(1.95, 0.07, 3, 24);
  ringGeo.rotateX(Math.PI / 2);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
  const pipGeo = new THREE.OctahedronGeometry(0.2, 0);
  pipGeo.scale(1.2, 0.45, 0.7);
  const pips = new THREE.InstancedMesh(pipGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n * PIPS);
  // ford ripples
  const rippleCap = ctx.lowQuality ? 8 : 24;
  const ripGeo = new THREE.TorusGeometry(1, 0.06, 3, 20);
  ripGeo.rotateX(Math.PI / 2);
  const ripples = new THREE.InstancedMesh(ripGeo, new THREE.MeshBasicMaterial({ color: 0xeafff6, transparent: true, opacity: 0.55, depthWrite: false }), rippleCap);
  ripples.frustumCulled = false;
  group.add(palms, dates, rings, pips, ripples);

  const last = new Array<number>(n).fill(-1);
  const pop = new Array<number>(n).fill(0);
  const wither = new Array<number>(n).fill(0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const green = new THREE.Color(0x7dff8a);
  const dim = new THREE.Color(0x2a4a2a);
  const brown = new THREE.Color(0x8a6a3a);
  const leaf = new THREE.Color(0x5fa044);
  const up = new THREE.Vector3(0, 1, 0);
  const lush = new THREE.Color(0x7fc24e);

  return {
    object: group,
    sync(s: GameState, dt: number, time: number) {
      const st = s.mech as GroveSt | undefined;
      if (!st || st.kind !== 'grove') return;
      for (let i = 0; i < n; i++) {
        const pid = def.pads[i]!;
        const stage = st.stage[pid] ?? 0;
        const occupied = (st.owner[pid] ?? -1) >= 0;
        if (last[i]! >= 0 && stage > last[i]!) pop[i] = POP;
        if (last[i]! > 0 && stage === 0) wither[i] = WITHER;
        last[i] = stage;
        if (pop[i]! > 0) pop[i] = Math.max(0, pop[i]! - dt);
        if (wither[i]! > 0) wither[i] = Math.max(0, wither[i]! - dt);
        const sp = spots[i]!;
        // height 0.35 → 1.0 over stages 0..5; an empty pad shows a knee-high sapling
        let h = occupied ? 0.35 + (0.65 * stage) / def.maxStage : 0.16;
        if (pop[i]! > 0) { const k = 1 - pop[i]! / POP; h *= 1 + 0.15 * Math.sin(k * Math.PI); }
        let sink = 0;
        if (wither[i]! > 0) { const k = wither[i]! / WITHER; h *= 0.7 + 0.3 * k; sink = (1 - k) * 0.6; }
        q.setFromAxisAngle(up, sp.yaw);
        v.set(sp.x, sp.y - sink, sp.z);
        sc.setScalar(h);
        m.compose(v, q, sc);
        palms.setMatrixAt(i, m);
        col.copy(leaf);
        if (wither[i]! > 0) col.lerp(brown, wither[i]! / WITHER);
        else if (occupied) col.lerp(lush, stage / def.maxStage * 0.6);
        palms.setColorAt(i, col);
        // dates at full growth (top of the trunk ≈ 5.8 × scale)
        const full = occupied && stage >= def.maxStage;
        v.set(sp.x + 0.25 * h, sp.y + 5.75 * h - sink, sp.z + 0.1);
        sc.setScalar(full ? h * (1 + 0.08 * Math.sin(time * 3 + i)) : 0.0001);
        m.compose(v, q.identity(), sc);
        dates.setMatrixAt(i, m);
        // rim ring: green, pulsing softly on an empty grove pad
        const pad = map.pads[pid]!;
        v.set(pad.x, 0.37, pad.z);
        sc.setScalar(1);
        m.compose(v, q.identity(), sc);
        rings.setMatrixAt(i, m);
        const pulse = occupied ? 0.55 + 0.45 * (stage / def.maxStage) : 0.35 + 0.3 * (ctx.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.4 + i));
        rings.setColorAt(i, col.copy(green).multiplyScalar(pulse));
        for (let k = 0; k < PIPS; k++) {
          const a = -Math.PI / 2 + (k - (PIPS - 1) / 2) * 0.42;
          v.set(pad.x + Math.cos(a) * 1.95, 0.42, pad.z + Math.sin(a) * 1.95);
          q.setFromAxisAngle(up, -a);
          m.compose(v, q, sc.setScalar(1));
          pips.setMatrixAt(i * PIPS + k, m);
          pips.setColorAt(i * PIPS + k, k < stage ? col.copy(green).multiplyScalar(1.4) : dim);
        }
      }
      palms.instanceMatrix.needsUpdate = true;
      if (palms.instanceColor) palms.instanceColor.needsUpdate = true;
      dates.instanceMatrix.needsUpdate = true;
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      pips.instanceMatrix.needsUpdate = true;
      if (pips.instanceColor) pips.instanceColor.needsUpdate = true;
      // ford ripples under wading ground enemies
      let r = 0;
      for (const e of s.enemies) {
        if (r >= rippleCap) break;
        if (e.hp <= 0 || e.burrowed) continue;
        for (const f of def.fords) {
          if (e.lane !== f.lane || e.dist < f.from || e.dist > f.to) continue;
          const k = (time * 1.4 + e.id * 0.37) % 1;
          v.set(e.x, 0.16, e.z);
          sc.set(0.6 + k * 1.6, 1, 0.6 + k * 1.6);
          m.compose(v, q.identity(), sc);
          ripples.setMatrixAt(r++, m);
          break;
        }
      }
      ripples.count = r;
      ripples.instanceMatrix.needsUpdate = true;
    },
  };
}

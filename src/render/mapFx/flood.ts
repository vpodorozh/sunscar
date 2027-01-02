// MAPS2 §3.5 Drowned Wadi view. The bed water mesh (render/water.ts) is hidden while dry; a flood raises it: the
// warning blinks amber rings on the low pads, the surge reveals the water behind a foam crest racing down the bed
// (uFront, in lane-A distance: the bed channel's arc is lane distance), hold keeps it full, drain lowers it. Submerged
// low pads get a blue water ring. Spray blobs boil at the source while the water runs.
import * as THREE from 'three';
import { compiledOf } from '../../sim/map';
import { normalAt, pointAt } from '../../sim/path';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { setWaterFill } from '../water';
import type { MapFxContext, MapFxView } from './index';

type FloodSt = Extract<MechState, { kind: 'flood' }>;
const CREST = 9; // foam blobs across the crest
const SPRAY = 6;

export function buildFloodView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'flood') throw new Error('flood view on a non-flood map');
  const group = new THREE.Group();
  group.name = 'mapfx-flood';
  const path = compiledOf(map).paths[def.lane]!;
  const water = ctx.water;
  const level = water ? water.userData.level : 0.6;
  const half = 9;

  const ringGeo = new THREE.TorusGeometry(2.3, 0.14, 3, 24);
  ringGeo.rotateX(Math.PI / 2);
  // the submerged / warning rings are the pad's offline state: unfogged and drawn after the water (renderOrder 2), so
  // they read through storm fog and silted water (release review #1 S2)
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false }), def.lowPads.length);
  rings.renderOrder = 4;
  const blobGeo = new THREE.IcosahedronGeometry(1, 0);
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xeef4ec, roughness: 0.6, flatShading: true, transparent: true, opacity: 0.92 });
  const blobs = new THREE.InstancedMesh(blobGeo, foamMat, CREST + SPRAY);
  blobs.frustumCulled = false;
  group.add(rings, blobs);
  if (water) { water.visible = false; setWaterFill(water, 0); }

  let fill = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const amber = new THREE.Color(0xffb040);
  const blue = new THREE.Color(0x8fe0ff);
  const off = new THREE.Color(0x000000);
  const pt = { x: 0, z: 0 };
  const nm = { x: 0, z: 0 };
  const src = pointAt(path, def.bedTo);
  const srcN = normalAt(path, def.bedTo);

  return {
    object: group,
    sync(s: GameState, dt: number, time: number) {
      const st = s.mech as FloodSt | undefined;
      if (!st || st.kind !== 'flood') return;
      // water level
      let target = 0;
      if (st.phase === 2 || st.phase === 3) target = 1;
      else if (st.phase === 4) target = Math.max(0, st.t / def.drain);
      fill += (target - fill) * Math.min(1, dt * (target > fill ? 4 : 2));
      if (fill < 0.002 && target === 0) fill = 0;
      if (water) {
        water.visible = fill > 0;
        setWaterFill(water, fill);
        const u = water.userData.u;
        u.uFrontOn.value = st.phase === 2 ? 1 : 0;
        u.uFront.value = st.front;
        u.uFlow.value = st.phase === 2 ? 6 : st.phase === 3 ? 3 : 1.2;
        u.uSilt.value = st.phase >= 2 ? 0.55 : 0;
      }
      // low pads: amber blink on the warning, a blue ring while submerged
      for (let i = 0; i < def.lowPads.length; i++) {
        const pad = map.pads[def.lowPads[i]!]!;
        let k = 0;
        if (st.phase === 1) {
          k = ctx.reducedMotion ? 0.8 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 9));
          col.copy(amber).multiplyScalar(k);
        } else if (st.under[i] === 1) {
          k = 0.8;
          col.copy(blue).multiplyScalar(0.95 + 0.2 * Math.sin(time * 2 + i));
        } else col.copy(off);
        const r = k > 0 ? 1 + (st.phase === 1 || ctx.reducedMotion ? 0 : 0.06 * Math.sin(time * 3 + i)) : 0.0001;
        m.compose(v.set(pad.x, level + 0.06, pad.z), q.identity(), sc.setScalar(r));
        rings.setMatrixAt(i, m);
        rings.setColorAt(i, col);
      }
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      // crest foam (surge) and source spray (surge + hold)
      let n = 0;
      if (st.phase === 2) {
        pointAt(path, st.front, pt);
        normalAt(path, st.front, nm);
        for (let k = 0; k < CREST; k++) {
          const a = (k / (CREST - 1)) * 2 - 1;
          const bob = ctx.reducedMotion ? 0 : Math.sin(time * 11 + k * 1.7) * 0.25;
          v.set(pt.x + nm.x * a * half, level + 0.35 + bob, pt.z + nm.z * a * half);
          const r = 0.9 + 0.5 * (1 - Math.abs(a)) + 0.2 * Math.sin(time * 7 + k);
          m.compose(v, q.identity(), sc.set(r * 1.3, r * 0.55, r));
          blobs.setMatrixAt(n++, m);
        }
      }
      if (st.phase === 2 || st.phase === 3) {
        for (let k = 0; k < SPRAY; k++) {
          const ph = (time * 0.9 + k / SPRAY) % 1;
          const a = ((k * 0.618) % 1) * 2 - 1;
          v.set(src.x + srcN.x * a * half * 0.8, level + 0.2 + ph * 2.2, src.z + srcN.z * a * half * 0.8);
          const r = (1 - ph) * 1.1 + 0.2;
          m.compose(v, q.identity(), sc.setScalar(r));
          blobs.setMatrixAt(n++, m);
        }
      }
      blobs.count = n;
      blobs.instanceMatrix.needsUpdate = true;
    },
  };
}

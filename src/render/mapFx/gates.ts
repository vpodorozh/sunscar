// MAPS2 §4.5 Nightbloom view (5 draw calls): the two sluice doors at the fork (raised = shut), their stone posts,
// glowing crystals along both branches (dim blue when spent → bright violet-cyan at full bloom), rings on the branch
// pads coloured the same way, plus the ring at the fork (grey while the gate cools down, bright when it can move),
// and the branch chevrons (open branch bright with a chase pulse, shut branch at 25%, the shared tail always lit).
import * as THREE from 'three';
import { NIGHTBLOOM_DOORS } from '../../sim/data/maps/nightbloom';
import { compiledOf } from '../../sim/map';
import { directionAt, pointAt } from '../../sim/path';
import type { GameState, MapDef, MechState } from '../../sim/types';
import { crystalGeometry, floraMaterial } from '../flora';
import { clearOf } from '../props';
import { groundHeight } from '../terrain';
import type { MapFxContext, MapFxView } from './index';

type GatesSt = Extract<MechState, { kind: 'gates' }>;
const DOOR_H = 3.2;

/** Lane distance where each branch first meets a vertex of the other (render copy of sim rejoinOf). */
function rejoins(map: MapDef, fork: number, branches: [string, string]): [number, number] {
  const c = compiledOf(map);
  const at = (b: 0 | 1): number => {
    const own = map.lanes[branches[b] as 'A']!;
    const other = map.lanes[branches[1 - b] as 'A']!;
    const path = c.paths[branches[b] as 'A']!;
    for (let i = 0; i < own.length; i++) {
      if (path.cum[i]! <= fork) continue;
      if (other.some((q) => q.x === own[i]!.x && q.z === own[i]!.z)) return path.cum[i]!;
    }
    return path.length;
  };
  return [at(0), at(1)];
}

export function buildGatesView(map: MapDef, ctx: MapFxContext): MapFxView {
  const def = map.mechanic!;
  if (def.kind !== 'gates') throw new Error('gates view on a non-gates map');
  const group = new THREE.Group();
  group.name = 'mapfx-gates';
  const c = compiledOf(map);
  const rj = rejoins(map, def.fork, def.branches);
  const D = NIGHTBLOOM_DOORS;
  const doorZ = [D.north, D.south];
  const w = map.laneWidth + 1.2;

  // 1 doors (slab with a rune strip, moved vertically)
  const doorGeo = new THREE.BoxGeometry(w, DOOR_H, 0.7);
  doorGeo.translate(0, DOOR_H / 2, 0);
  const doors = new THREE.InstancedMesh(doorGeo, new THREE.MeshStandardMaterial({ color: 0x4a4f6a, emissive: 0x3a2a8a, emissiveIntensity: 0.5, roughness: 0.8, flatShading: true }), 2);
  doors.castShadow = true;
  // 2 posts: two per door
  const postGeo = new THREE.CylinderGeometry(0.55, 0.75, DOOR_H + 1.4, 6);
  postGeo.translate(0, (DOOR_H + 1.4) / 2, 0);
  const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x3a3e54, roughness: 0.9, flatShading: true }), 4);
  posts.castShadow = true;
  for (let i = 0; i < 4; i++) {
    const z = doorZ[i >> 1]!;
    const x = D.x + (i & 1 ? 1 : -1) * (w / 2 + 0.5);
    posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, groundHeight(x, z) - 0.2, z));
  }
  posts.instanceMatrix.needsUpdate = true;

  // 3 crystals along each branch, 6.5 off the lane, every 9 units, where clear
  const spots: { x: number; z: number; y: number; b: 0 | 1; s: number; yaw: number }[] = [];
  for (const b of [0, 1] as const) {
    const path = c.paths[def.branches[b]]!;
    const pt = { x: 0, z: 0 };
    const dir = { x: 0, z: 0 };
    let k = 0;
    for (let d = def.fork + 6; d < rj[b] - 4; d += 9, k++) {
      pointAt(path, d, pt);
      directionAt(path, d, dir);
      for (const side of [-1, 1]) {
        const off = 6.3 + ((k * 7 + (side > 0 ? 3 : 0)) % 5) * 0.35;
        const x = pt.x - dir.z * side * off;
        const z = pt.z + dir.x * side * off;
        if (!clearOf(map, x, z, 0.3, false)) continue;
        spots.push({ x, z, y: groundHeight(x, z), b, s: 1.1 + ((k * 13 + side + 7) % 7) * 0.12, yaw: k * 1.3 + side });
      }
    }
  }
  const crystalMat = floraMaterial(1.1);
  crystalMat.roughness = 0.35;
  const crystals = new THREE.InstancedMesh(crystalGeometry(), crystalMat, Math.max(1, spots.length));
  crystals.count = spots.length;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => {
    q.setFromAxisAngle(up, p.yaw);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ((i % 5) - 2) * 0.08);
    m.compose(v.set(p.x, p.y - 0.2, p.z), q.multiply(tilt), sc.setScalar(p.s));
    crystals.setMatrixAt(i, m);
  });
  crystals.instanceMatrix.needsUpdate = true;

  // 4 rings: branch pads + the fork ring (last)
  const padIds = def.padBranch.map((b, i) => (b >= 0 ? i : -1)).filter((i) => i >= 0);
  const ringGeo = new THREE.TorusGeometry(1, 0.05, 3, 28);
  ringGeo.rotateX(Math.PI / 2);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), padIds.length + 1);
  padIds.forEach((pid, i) => {
    const p = map.pads[pid]!;
    rings.setMatrixAt(i, m.compose(v.set(p.x, 0.38, p.z), q.identity(), sc.setScalar(2.05)));
  });
  const forkPt = pointAt(c.paths[def.branches[0]]!, def.fork);
  rings.setMatrixAt(padIds.length, m.compose(v.set(forkPt.x, 0.06, forkPt.z), q.identity(), sc.setScalar(D.pick)));
  rings.instanceMatrix.needsUpdate = true;

  // 5 chevrons: both branches from the fork to their rejoin, then lane A's shared tail
  const chevGeo = (() => {
    const a = new THREE.BoxGeometry(0.24, 0.04, 1.5);
    a.translate(0, 0, 0);
    const l = a.clone().rotateY(0.75).translate(-0.5, 0, -0.35);
    const r = a.clone().rotateY(-0.75).translate(0.5, 0, -0.35);
    const pos = [...(l.getAttribute('position').array as Float32Array), ...(r.getAttribute('position').array as Float32Array)];
    const idx = [...(l.index!.array as ArrayLike<number> & Iterable<number>)];
    const off = l.getAttribute('position').count;
    for (const i of r.index!.array as ArrayLike<number> & Iterable<number>) idx.push(i + off);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  })();
  const chevs: { b: -1 | 0 | 1; d: number }[] = [];
  const chevM: THREE.Matrix4[] = [];
  const addChev = (lane: string, b: -1 | 0 | 1, d: number) => {
    const path = c.paths[lane as 'A']!;
    const pt = pointAt(path, d);
    const dir = directionAt(path, d);
    const yaw = Math.atan2(dir.x, dir.z);
    chevs.push({ b, d });
    chevM.push(new THREE.Matrix4().compose(new THREE.Vector3(pt.x, 0.03, pt.z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)));
  };
  for (const b of [0, 1] as const) for (let d = def.fork + 4; d < rj[b]; d += 7) addChev(def.branches[b], b, d);
  const pathA = c.paths[def.branches[0]]!;
  for (let d = rj[0] + 3; d < pathA.length - 3; d += 7) addChev(def.branches[0], -1, d);
  const chevrons = new THREE.InstancedMesh(chevGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), Math.max(1, chevs.length));
  chevrons.count = chevs.length;
  chevM.forEach((mm, i) => chevrons.setMatrixAt(i, mm));
  chevrons.instanceMatrix.needsUpdate = true;

  group.add(doors, posts, crystals, rings, chevrons);

  const doorY = [0, 0];
  let first = true;
  const col = new THREE.Color();
  const spent = new THREE.Color(0x2a3a6a);
  const bloom = new THREE.Color(0x9ff4ff);
  const bloom2 = new THREE.Color(0xd79bff);
  const cool = new THREE.Color(0x4a4a5a);
  const ready = new THREE.Color(0xa8e8ff);
  const chev = new THREE.Color(0x7fe0ff);
  const chargeCol = (k: number, t: number, i: number, out: THREE.Color): THREE.Color => {
    out.copy(spent).lerp(i % 2 ? bloom2 : bloom, k);
    const tw = ctx.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(t * 1.7 + i * 2.1);
    return out.multiplyScalar((0.45 + 0.6 * k) * tw);
  };

  return {
    object: group,
    pick: { x: forkPt.x, z: forkPt.z, r: D.pick },
    sync(s: GameState, dt: number, time: number) {
      const st = s.mech as GatesSt | undefined;
      if (!st || st.kind !== 'gates') return;
      // doors: the door across the OPEN branch sinks, the other stands
      for (let i = 0; i < 2; i++) {
        const target = st.open === i ? -DOOR_H + 0.15 : 0;
        doorY[i] = first ? target : doorY[i]! + (target - doorY[i]!) * Math.min(1, dt * 5);
        const z = doorZ[i]!;
        m.compose(v.set(D.x, groundHeight(D.x, z) + doorY[i]!, z), q.identity(), sc.setScalar(1));
        doors.setMatrixAt(i, m);
      }
      first = false;
      doors.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < spots.length; i++) crystals.setColorAt(i, chargeCol(st.charge[spots[i]!.b], time, i, col));
      if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
      padIds.forEach((pid, i) => rings.setColorAt(i, chargeCol(st.charge[def.padBranch[pid] as 0 | 1], time, i, col)));
      const rdy = st.cd <= 0;
      col.copy(rdy ? ready : cool).multiplyScalar(rdy && !ctx.reducedMotion ? 0.75 + 0.25 * Math.sin(time * 3) : 0.7);
      rings.setColorAt(padIds.length, col);
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      for (let i = 0; i < chevs.length; i++) {
        const ch = chevs[i]!;
        const open = ch.b === -1 || ch.b === st.open;
        let k = open ? 0.9 : 0.25;
        if (open && !ctx.reducedMotion) k *= 0.55 + 0.45 * Math.max(0, Math.sin(ch.d * 0.35 - time * 5));
        chevrons.setColorAt(i, col.copy(chev).multiplyScalar(k));
      }
      if (chevrons.instanceColor) chevrons.instanceColor.needsUpdate = true;
    },
  };
}

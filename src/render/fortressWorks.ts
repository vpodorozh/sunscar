// Fortress Works visuals (docs/tech/FORTRESS.md §6): everything the fortress grows from Oasite, derived from the state
// every frame (restart, resume and replay all show the right fortress). Children of Fortress.model (the authored
// frame, The Scar's gate at (46, 0) facing -x), so placeFortress moves them with the model.
//   BATTERY  twin-barrel pods that rise out of hatches on the gate towers / shoulders and yaw to their last target;
//            from tier 5 the barrels lengthen and gain a green glow strip
//   ARRAY    a mast with a rotating dish on the rear mast, one emerald shard per tier circling the core housing
//   BASTION  sleeve rings along the main gun barrel, a muzzle brake at tier 3, a green strip over the amber one
//   PLATING  one green-edged armour slab per plate on the side walls
//   rank     Oasite crystal clusters on the core housing and wall tops; the core crystal turns emerald
//   charge   a tall emerald spire above the core, pulsing; flares during the telegraph
// Draw calls: 5 instanced / merged meshes (the BASTION sleeves, brake and strip are one merged barrel mesh, rebuilt per
// tier; 1.1.0), < 3k triangles, no lights.
import * as THREE from 'three';
import { FORT } from '../sim/data/fortress';
import type { FortState, MapDef } from '../sim/types';
import { MODEL_CENTER, MODEL_GATE, type Fortress } from './fortress';
import { Geo, P } from './geometry/builders';
import { glowMaterial } from './materials';

/** The only emerald in the game; FX palettes never recolour it. */
export const OASITE = 0x35f0a0;
const SOLITE_BLUE = 0x3ad1ff;

const GUNS = FORT.battery.guns;
const PLATE_SLOTS = 8; // per side
const RING_MAX = 8;
const SLEEVE_MAX = 6;

/** Crystal clusters: [x, y, z, size, rank needed]. Model frame. */
const CLUSTERS: readonly [number, number, number, number, number][] = [
  [58.2, 12.2, -2.2, 0.55, 1], [58.4, 12.1, 2.3, 0.5, 1],
  [61.6, 10.6, -2.9, 0.7, 3], [61.5, 10.5, 3.0, 0.65, 3], [60.8, 12.0, 0.2, 0.45, 3],
  [47.6, 13.0, -8.6, 0.6, 6], [47.6, 13.0, 8.6, 0.6, 6], [55.0, 12.0, -5.7, 0.5, 6], [55.0, 12.0, 5.7, 0.5, 6],
  [52.0, 8.4, -9.4, 0.7, 10], [57.5, 8.4, -9.4, 0.6, 10], [52.0, 8.4, 9.4, 0.7, 10], [57.5, 8.4, 9.4, 0.6, 10],
  [62.6, 8.0, -6.5, 0.9, 15], [62.6, 8.0, 6.5, 0.9, 15], [49.0, 12.4, -4.5, 0.55, 15], [49.0, 12.4, 4.5, 0.55, 15],
];
const CORE = new THREE.Vector3(59.5, 14.2, 0);
const MAST = new THREE.Vector3(61, 18.6, -4);

interface GunMount { x: number; y: number; z: number; ry: number }

/** Gate frames in the model frame: index 0 = the main gate; the rest as placeFortress places extra gate modules. */
function gateFrames(map: MapDef): { x: number; z: number; ry: number }[] {
  const out = [{ x: MODEL_GATE.x, z: MODEL_GATE.z, ry: 0 }];
  const gate = map.gates[0]!;
  const c = Math.cos(-map.fortress.yaw);
  const sn = Math.sin(-map.fortress.yaw);
  for (const gi of map.gates.slice(1)) {
    const wx = gi.x - gate.x;
    const wz = gi.z - gate.z;
    const mx = wx * c + wz * sn + MODEL_GATE.x;
    const mz = -wx * sn + wz * c + MODEL_GATE.z;
    const dx = mx - MODEL_CENTER.x;
    const dz = mz - MODEL_CENTER.z;
    const len = Math.hypot(dx, dz) || 1;
    out.push({ x: mx, z: mz, ry: Math.atan2(dz / len, -dx / len) });
  }
  return out;
}

/** Gun i's mount. Single gate: tower fronts, then the main block's shoulders. Two gates: guns 1 and 3 on gate 1. */
function gunMounts(map: MapDef): GunMount[] {
  const g = gateFrames(map);
  const single = g.length === 1;
  const out: GunMount[] = [];
  for (let i = 0; i < GUNS; i++) {
    const gi = single ? 0 : i % g.length;
    const f = g[gi]!;
    const side = (single ? i % 2 : (i >> 1) % 2) === 0 ? -1 : 1;
    if (single && i >= 2) { out.push({ x: 52.5, y: 8.2, z: side * 7.6, ry: 0 }); continue; }
    // gate-local (-0.3 / -1.9, 9, ±7.2) → model frame (ry about the gate)
    const lx = gi === 0 ? 45.7 - MODEL_GATE.x : -1.9;
    const lz = side * 7.2;
    const c = Math.cos(f.ry);
    const s = Math.sin(f.ry);
    out.push({ x: f.x + lx * c + lz * s, y: 9.0, z: f.z - lx * s + lz * c, ry: f.ry });
  }
  return out;
}

function gunGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const M = P.metal;
  const D = P.dark;
  // bracket + pod (pivot at the pod centre; barrels along -x, the gate's outward facing)
  g.box(1.5, 0.5, 1.5, { y: -0.75, color: D });
  g.box(1.7, 1.0, 1.4, { color: M });
  g.box(0.5, 0.25, 1.5, { x: 0.35, y: 0.55, color: P.plate });
  for (const z of [-0.34, 0.34]) g.tube(0.17, 2.1, 6, { x: -0.6, z, ry: -Math.PI / 2, color: D });
  g.box(0.3, 0.3, 0.3, { x: 0.55, y: 0.6, z: 0.45, color: OASITE, glow: 1.6 });
  return g.build();
}

function plateGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.box(1.35, 2.2, 0.35, { color: P.plate });
  g.box(1.45, 0.14, 0.42, { y: 1.1, color: OASITE, glow: 1.4 });
  g.box(1.45, 0.14, 0.42, { y: -1.1, color: OASITE, glow: 1.4 });
  g.box(0.9, 0.9, 0.12, { z: 0.2, color: P.metal });
  return g.build();
}

/** BASTION tier 1–6 on the barrel (barrel-local, +z): one sleeve per tier, a muzzle brake from tier 3, the strip. */
function barrelGeometry(tier: number): THREE.BufferGeometry {
  const g = new Geo();
  for (let i = 0; i < tier; i++) g.tube(0.72, 0.42, 10, { z: 1.6 + i * 0.7, color: P.steel });
  if (tier >= 3) g.tube(1.08, 0.504, 10, { z: 6.35, color: P.steel });
  g.box(0.23, 0.23, 4.6, { y: 0.66, z: 3.3, color: OASITE, glow: 1.3 });
  return g.build();
}

function mastGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const M = P.metal;
  g.box(0.9, 0.9, 0.9, { color: M });
  g.box(0.25, 3.2, 0.25, { y: 1.9, color: M });
  // lattice: crossed struts
  for (let i = 0; i < 3; i++) g.box(0.08, 1.2, 0.08, { y: 0.9 + i, rz: 0.7, color: P.dark });
  const dish = new THREE.SphereGeometry(1.5, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.32);
  dish.rotateZ(Math.PI / 2 + 0.35);
  g.add(dish, { x: 0.2, y: 3.6, color: P.steel });
  g.box(0.7, 0.12, 0.12, { x: -0.55, y: 3.75, color: M });
  g.octa(0.22, { x: -0.95, y: 3.78, color: OASITE, glow: 2 });
  return g.build();
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
const blue = new THREE.Color(SOLITE_BLUE);
const green = new THREE.Color(OASITE);
const white = new THREE.Color(0xeafff4);

function setInst(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx): void {
  tmpP.set(x, y, z);
  tmpQ.setFromEuler(tmpE.set(rx, ry, rz));
  tmpS.set(sx, sy, sz);
  mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS));
}

const easeBack = (t: number) => { const c = 1.9; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

export interface FortressWorks {
  group: THREE.Group;
  sync(fort: FortState | null, map: MapDef, dt: number, time: number): void;
  /** Gun i aims at a world point (from the last `fort/gun` event). */
  aim(i: number, x: number, z: number): void;
  /** World-space muzzle of gun i. */
  gunMuzzle(i: number, out: THREE.Vector3): THREE.Vector3;
  /** World-space position of plate slot i (the last plate held = the one that shatters next). */
  plateWorld(i: number, out: THREE.Vector3): THREE.Vector3;
  /** World-space core crystal / spire top. */
  coreWorld(out: THREE.Vector3): THREE.Vector3;
  /** Something was just bought: a short white-green flash on the new part. */
  flare(): void;
  dispose(): void;
}

export function buildFortressWorks(f: Fortress): FortressWorks {
  const mat = glowMaterial({ glowIntensity: 2.4, roughness: 0.6, metalness: 0.35, gameplay: true });
  const group = new THREE.Group();
  group.name = 'fortress-works';
  f.model.add(group);

  const guns = new THREE.InstancedMesh(gunGeometry(), mat, GUNS);
  const plates = new THREE.InstancedMesh(plateGeometry(), mat, PLATE_SLOTS * 2);
  const crystalGeo = new Geo().octa(1, { color: 0xffffff, glow: 1.2 }).build();
  const crystalCount = CLUSTERS.length + RING_MAX + GUNS + 2; // clusters, array shards, gun strips, core cap, spire
  const crystals = new THREE.InstancedMesh(crystalGeo, mat, crystalCount);
  const mast = new THREE.Mesh(mastGeometry(), mat);
  // BASTION: sleeves + muzzle brake + green strip merged into one barrel-local mesh, rebuilt when the tier changes
  const barrel = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  let barrelTier = 0;
  for (const m of [guns, plates, crystals, mast, barrel]) { m.castShadow = m !== crystals; m.frustumCulled = false; }
  guns.count = 0; plates.count = 0;
  group.add(guns, plates, crystals, mast);
  f.gunBarrel.add(barrel);
  barrel.visible = false;
  mast.position.copy(MAST);
  mast.visible = false;

  // per-instance colours (crystals: green, the core cap lerps from Solite blue)
  for (let i = 0; i < crystalCount; i++) crystals.setColorAt(i, green);

  let mounts: GunMount[] = [];
  let mapKey = '';
  const yaw = new Float32Array(GUNS);
  const yawTo = new Float32Array(GUNS).fill(NaN);
  const rise = new Float32Array(GUNS).fill(1);
  const platePop = new Float32Array(PLATE_SLOTS * 2).fill(1);
  let last: { battery: number; plating: number; rank: number; forged: number } | null = null;
  let flareT = 0;

  const works: FortressWorks = {
    group,
    sync(fort, map, dt, time) {
      const key = `${map.id}:${map.gates.length}:${map.gates.map((g) => `${g.x},${g.z}`).join(';')}:${map.fortress.yaw}`;
      if (key !== mapKey) {
        mapKey = key;
        mounts = gunMounts(map);
        yawTo.fill(NaN);
        for (let i = 0; i < GUNS; i++) yaw[i] = mounts[i]!.ry;
      }
      const battery = fort?.battery ?? 0;
      const plating = fort?.plating ?? 0;
      const rank = fort ? fort.array + fort.battery + fort.bastion : 0;
      // a fresh or restored state (forged went down, or several purchases at once): snap, no rise animation
      const snap = !last || (fort?.forged ?? 0) < last.forged || battery > last.battery + 1;
      if (snap) { rise.fill(1); platePop.fill(1); }
      else if (last) {
        for (let i = last.battery; i < Math.min(GUNS, battery); i++) rise[i] = 0;
        for (let i = last.plating; i < plating && i < PLATE_SLOTS * 2; i++) platePop[i] = 0;
      }
      last = { battery, plating, rank, forged: fort?.forged ?? 0 };
      flareT = Math.max(0, flareT - dt);

      // ---- BATTERY ----
      const n = Math.min(GUNS, battery);
      const steps = Math.min(4, Math.max(0, Math.ceil((battery - GUNS) / 2)));
      guns.count = n;
      for (let i = 0; i < n; i++) {
        const m = mounts[i]!;
        rise[i] = Math.min(1, rise[i]! + dt / 0.35);
        const r = easeBack(rise[i]!);
        const want = yawTo[i]!;
        if (!Number.isNaN(want)) {
          let d = want - yaw[i]!;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          yaw[i] = yaw[i]! + d * Math.min(1, dt * 10);
        }
        const len = 1 + 0.18 * steps;
        setInst(guns, i, m.x, m.y - 1.6 * (1 - r), m.z, 0, yaw[i]!, 0, 1.05, 1.05 * Math.max(0.05, r), 1.05);
        // barrels lengthen: the pod's x scale stretches the twin barrels outward
        if (steps > 0) { guns.getMatrixAt(i, tmpM); tmpM.multiply(new THREE.Matrix4().makeScale(len, 1, 1)); guns.setMatrixAt(i, tmpM); }
      }
      guns.instanceMatrix.needsUpdate = true;

      // ---- crystals: clusters, array shards, gun glow strips, core cap, spire ----
      let c = 0;
      for (const [x, y, z, sz, need] of CLUSTERS) {
        const on = rank >= need;
        const bob = on ? 1 + 0.06 * Math.sin(time * 2 + x) : 0;
        setInst(crystals, c++, x, y, z, 0.25 * z, x, 0.2, on ? sz * bob : 0, on ? sz * 1.7 * bob : 0, on ? sz * bob : 0);
      }
      const arr = Math.min(RING_MAX, fort?.array ?? 0);
      for (let k = 0; k < RING_MAX; k++) {
        const a = (k / RING_MAX) * Math.PI * 2 + time * 0.5;
        const on = k < arr;
        setInst(crystals, c++, CORE.x + Math.cos(a) * 3.6, 11.0, CORE.z + Math.sin(a) * 3.6, 0, -a, Math.PI / 2, on ? 0.28 : 0, on ? 0.9 : 0, on ? 0.28 : 0);
      }
      for (let i = 0; i < GUNS; i++) {
        const on = i < n && steps > 0;
        const m = mounts[i]!;
        const len = 1 + 0.18 * steps;
        const cy = Math.cos(yaw[i]!);
        const sy = Math.sin(yaw[i]!);
        // strip on top of the barrels: pod-local (-1.2 × len, 0.35, 0) rotated by yaw
        const lx = -1.3 * len;
        setInst(crystals, c++, m.x + lx * cy, m.y + 0.42, m.z - lx * sy, 0, yaw[i]!, Math.PI / 2, on ? 0.09 : 0, on ? 1.1 * len : 0, on ? 0.09 : 0);
      }
      // core cap: grows over the blue crystal, colour lerps to emerald with rank
      const coreK = Math.min(1, rank / 10);
      const coreOn = rank > 0;
      setInst(crystals, c, CORE.x, CORE.y, CORE.z, 0, time * 0.6, 0, coreOn ? 1.75 + 0.15 * Math.sin(time * 3) : 0);
      crystals.setColorAt(c++, tmpC.copy(blue).lerp(green, 0.35 + 0.65 * coreK).lerp(white, flareT * 1.5));
      // spire: a held charge pulses; the telegraph flares it
      const charged = (fort?.charge ?? 0) > 0;
      const tele = fort ? fort.flashT >= 0 : false;
      const spireOn = charged || tele;
      const pulse = tele ? 1.6 + 0.6 * Math.sin(time * 40) : 1 + 0.12 * Math.sin(time * 4);
      setInst(crystals, c, CORE.x, CORE.y + 6.5, CORE.z, 0, time * 1.4, 0, spireOn ? 0.7 * pulse : 0, spireOn ? 4.2 * pulse : 0, spireOn ? 0.7 * pulse : 0);
      crystals.setColorAt(c++, tele ? white : green);
      crystals.instanceMatrix.needsUpdate = true;
      if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;

      // ---- ARRAY mast ----
      mast.visible = arr > 0;
      if (mast.visible) mast.rotation.y = time * 1.2;

      // ---- PLATING: slots alternate sides, front to back ----
      const np = Math.min(PLATE_SLOTS * 2, plating);
      plates.count = np;
      for (let i = 0; i < np; i++) {
        platePop[i] = Math.min(1, platePop[i]! + dt / 0.25);
        const side = i % 2 === 0 ? -1 : 1;
        const slot = i >> 1;
        const x = 49.2 + slot * 1.6;
        const k = easeBack(platePop[i]!);
        setInst(plates, i, x, 3.4, side * 10.05, side * -0.16, 0, 0, Math.max(0.01, k));
      }
      plates.instanceMatrix.needsUpdate = true;

      // ---- BASTION: sleeves along the barrel (barrel-local, +z), brake at tier 3, green strip ----
      const bt = Math.min(SLEEVE_MAX, fort?.bastion ?? 0);
      if (bt !== barrelTier) {
        barrelTier = bt;
        barrel.visible = bt > 0;
        if (bt > 0) {
          barrel.geometry.dispose();
          barrel.geometry = barrelGeometry(bt);
        }
      }
    },
    aim(i, x, z) {
      if (i < 0 || i >= GUNS || !mounts[i]) return;
      // world → model frame: undo the group (yaw) and model offset
      tmpP.set(x, 0, z);
      f.model.worldToLocal(tmpP);
      const m = mounts[i]!;
      // barrels point along the pod's -x: yaw so that (-cos, sin) faces the target
      yawTo[i] = Math.atan2(tmpP.z - m.z, -(tmpP.x - m.x));
    },
    gunMuzzle(i, out) {
      const m = mounts[i];
      if (!m) return f.model.localToWorld(out.set(MODEL_GATE.x, 9, MODEL_GATE.z));
      const steps = Math.min(4, Math.max(0, Math.ceil(((last?.battery ?? 0) - GUNS) / 2)));
      const lx = -(2.5 * (1 + 0.18 * steps));
      const y = yaw[i]!;
      out.set(m.x + lx * Math.cos(y), m.y, m.z - lx * Math.sin(y));
      f.model.updateWorldMatrix(true, false);
      return f.model.localToWorld(out);
    },
    plateWorld(i, out) {
      const side = i % 2 === 0 ? -1 : 1;
      out.set(49.2 + (i >> 1) * 1.6, 3.4, side * 10.05);
      f.model.updateWorldMatrix(true, false);
      return f.model.localToWorld(out);
    },
    coreWorld(out) {
      f.model.updateWorldMatrix(true, false);
      return f.model.localToWorld(out.copy(CORE));
    },
    flare() { flareT = 0.5; },
    dispose() {
      group.removeFromParent();
      barrel.removeFromParent();
      barrel.geometry.dispose();
      for (const m of [guns, plates, crystals]) { m.geometry.dispose(); m.dispose(); }
      mast.geometry.dispose();
      mat.dispose();
    },
  };
  return works;
}

// Brutalist fortress: battered sandstone slabs, dark metal, recessed glowing Solite channels, rotating main gun.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geo, P } from './geometry/builders';
import { glowMaterial, type GlowMaterial } from './materials';
import { C } from './palette';
import type { MapDef } from '../sim/types';

/** The model is authored around The Scar's gate at (46, 0), gate facing -x. placeFortress moves it per map. */
export const MODEL_GATE = { x: 46, z: 0 };
/** Centre of the model's footprint: extra gates (MapDef.gates[1..]) face away from it. */
export const MODEL_CENTER = { x: 54.5, z: 0 };

/** Box whose top face is inset (battered walls). */
function frustum(wb: number, db: number, wt: number, dt: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, h, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wt : wb));
    p.setZ(i, p.getZ(i) * (top ? dt : db));
    p.setY(i, p.getY(i) + h / 2);
  }
  return g;
}

export interface Fortress {
  /** Pivot at the map's first gate, rotated by MapDef.fortress.yaw; the model hangs under it. */
  group: THREE.Group;
  gunYaw: THREE.Object3D;
  gunBarrel: THREE.Object3D;
  gunMat: GlowMaterial;
  mat: GlowMaterial;
  /** Model group (authored frame); holds the body, the gun and the extra-gate mesh. */
  model: THREE.Group;
  /** Gate modules for MapDef.gates[1..] (Twin Maw's east gate); null on single-gate maps. Rebuilt by placeFortress. */
  extraGates: THREE.Mesh | null;
  /** world-space muzzle of the main gun */
  muzzle(out: THREE.Vector3): THREE.Vector3;
}

/** Move the (map-independent) fortress model onto a map: pivot at gates[0], yaw from MapDef.fortress. */
export function placeFortress(f: Fortress, map: MapDef): void {
  const gate = map.gates[0]!;
  f.group.position.set(gate.x, 0, gate.z);
  f.group.rotation.y = map.fortress.yaw;
  if (f.extraGates) {
    f.model.remove(f.extraGates);
    f.extraGates.geometry.dispose();
    f.extraGates = null;
  }
  if (map.gates.length > 1) {
    const parts: THREE.BufferGeometry[] = [];
    const c = Math.cos(-map.fortress.yaw);
    const sn = Math.sin(-map.fortress.yaw);
    for (const gi of map.gates.slice(1)) {
      // world offset from gates[0] → pivot frame (undo the yaw) → authored model frame
      const wx = gi.x - gate.x;
      const wz = gi.z - gate.z;
      const mx = wx * c + wz * sn + MODEL_GATE.x;
      const mz = -wx * sn + wz * c + MODEL_GATE.z;
      const dx = mx - MODEL_CENTER.x;
      const dz = mz - MODEL_CENTER.z;
      const len = Math.hypot(dx, dz) || 1;
      parts.push(gateModule(mx, mz, Math.atan2(dz / len, -dx / len)));
    }
    const geo = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false)!;
    f.extraGates = new THREE.Mesh(geo, f.mat);
    f.extraGates.castShadow = true;
    f.extraGates.receiveShadow = true;
    f.model.add(f.extraGates);
  }
  f.group.updateMatrixWorld(true);
}

/**
 * A second gate in the model frame at (x, z), rotated by `ry` (authored facing -x like the main gate: ry = π faces +x):
 * slanted towers with Solite slits and red beacons, recessed door, lintel, plus a low apron slab.
 */
function gateModule(x: number, z: number, ry: number): THREE.BufferGeometry {
  const S = P.sand;
  const SD = P.sandDark;
  const M = P.metal;
  const D = P.dark;
  const G = C.soliteBlue;
  const g = new Geo();
  for (const tz of [-7.2, 7.2]) {
    g.add(frustum(4, 5.5, 3, 4.2, 12), { x: 1.6, z: tz, color: S });
    g.box(3.2, 0.5, 4.6, { x: 1.6, y: 12.1, z: tz, color: SD });
    g.box(0.25, 5, 0.6, { x: -0.45, y: 6.5, z: tz + (tz > 0 ? -1.2 : 1.2), color: D });
    g.box(0.2, 4, 0.2, { x: -0.55, y: 6.5, z: tz + (tz > 0 ? -1.2 : 1.2), color: G, glow: 1 });
    g.box(1.2, 1.2, 1.2, { x: 1.6, y: 12.9, z: tz, color: M });
    g.box(0.5, 0.5, 0.5, { x: 1.6, y: 13.7, z: tz, color: 0xff3b30, glow: 1.2 });
  }
  g.box(2.2, 6.2, 9.4, { x: 0.4, y: 3.1, color: D });
  g.box(0.5, 5.4, 8, { x: -0.6, y: 2.7, color: M });
  for (let i = -3; i <= 3; i++) g.box(0.6, 5.2, 0.25, { x: -0.7, y: 2.7, z: i * 1.1, color: D });
  g.box(0.6, 0.4, 9.2, { x: -0.7, y: 6.2, color: G, glow: 1.3 });
  g.box(1.5, 1.2, 10, { x: 0.2, y: 7.0, color: SD });
  g.add(frustum(6, 11, 5.5, 10.5, 0.5), { x: -1.5, color: 0x8a6c4e });
  const geo = g.build();
  geo.rotateY(ry);
  geo.translate(x, 0, z);
  return geo;
}

export function buildFortress(map: MapDef): Fortress {
  const S = P.sand;
  const SD = P.sandDark;
  const M = P.metal;
  const D = P.dark;
  const G = C.soliteBlue;
  const g = new Geo();
  // plinth + main battered block
  g.add(frustum(19, 24, 18, 23, 1.2), { x: 54, color: 0x8a6c4e });
  g.add(frustum(16, 20, 13, 17, 7), { x: 54.5, y: 1.2, color: S });
  // board-form bands
  for (let i = 0; i < 3; i++) g.add(frustum(16.2 - i * 0.9, 20.2 - i * 0.9, 15.9 - i * 0.9, 19.9 - i * 0.9, 0.18), { x: 54.5, y: 2.6 + i * 2.0, color: SD });
  // upper deck + crown
  g.add(frustum(11, 13, 9.5, 11.5, 3.2), { x: 55, y: 8.2, color: S });
  g.box(10, 0.5, 12, { x: 55, y: 11.5, color: SD });
  // gate towers (tall slanted slabs)
  for (const z of [-7.2, 7.2]) {
    g.add(frustum(4, 5.5, 3, 4.2, 12), { x: 47.6, z, color: S });
    g.box(3.2, 0.5, 4.6, { x: 47.6, y: 12.1, z, color: SD });
    g.box(0.25, 5, 0.6, { x: 45.55, y: 6.5, z: z + (z > 0 ? -1.2 : 1.2), color: D }); // slit
    g.box(0.2, 4, 0.2, { x: 45.45, y: 6.5, z: z + (z > 0 ? -1.2 : 1.2), color: G, glow: 1 });
    g.box(1.2, 1.2, 1.2, { x: 47.6, y: 12.9, z, color: M });
    g.box(0.5, 0.5, 0.5, { x: 47.6, y: 13.7, z, color: 0xff3b30, glow: 1.2 });
  }
  // gate: recessed dark metal door + Solite lintel
  g.box(2.2, 6.2, 9.4, { x: 46.4, y: 3.1, color: D });
  g.box(0.5, 5.4, 8, { x: 45.4, y: 2.7, color: M });
  for (let i = -3; i <= 3; i++) g.box(0.6, 5.2, 0.25, { x: 45.3, y: 2.7, z: i * 1.1, color: D });
  g.box(0.6, 0.4, 9.2, { x: 45.3, y: 6.2, color: G, glow: 1.3 });
  g.box(1.5, 1.2, 10, { x: 46.2, y: 7.0, color: SD });
  // side buttresses
  for (const z of [-10.6, 10.6]) {
    for (const x of [50, 55, 60]) {
      const b = frustum(2.2, 2.6, 1.0, 0.6, 6);
      b.rotateX(z > 0 ? -0.18 : 0.18);
      g.add(b, { x, z, color: S });
    }
    // recessed Solite channel along the wall
    g.box(12, 0.3, 0.3, { x: 55, y: 5.6, z: z > 0 ? 9.85 : -9.85, color: G, glow: 1.1 });
  }
  // rear: core housing + crystal
  g.add(frustum(6, 8, 4.5, 6, 4), { x: 59.5, y: 8.2, color: S });
  g.box(0.5, 3, 5, { x: 57.0, y: 10.2, color: D });
  g.box(0.3, 2.6, 0.3, { x: 56.8, y: 10.2, z: -1.5, color: G, glow: 1.2 });
  g.box(0.3, 2.6, 0.3, { x: 56.8, y: 10.2, z: 1.5, color: G, glow: 1.2 });
  g.octa(1.6, { x: 59.5, y: 14.2, color: G, glow: 2.0 });
  g.cyl(1.2, 1.6, 1.2, 8, { x: 59.5, y: 12.6, color: M });
  // masts
  g.box(0.3, 7, 0.3, { x: 61, y: 15, z: -4, color: M });
  g.box(0.3, 5, 0.3, { x: 61, y: 14, z: 4.5, color: M });
  g.box(0.4, 0.4, 0.4, { x: 61, y: 18.6, z: -4, color: 0xff3b30, glow: 1.4 });
  // deck gun ring
  g.cyl(2.6, 3.0, 1.2, 10, { x: 50, y: 11.2, color: M });
  g.torus(2.7, 0.12, { x: 50, y: 11.85, color: G, glow: 1.2 }, 20);
  // walkway slabs toward the gate
  g.box(4, 0.6, 14, { x: 49.5, y: 8.5, color: SD });

  const mat = glowMaterial({ glowIntensity: 2.2, roughness: 0.85, metalness: 0.08, gameplay: true });
  const body = new THREE.Mesh(g.build(), mat);
  body.castShadow = true;
  body.receiveShadow = true;

  // main gun
  const gunMat = glowMaterial({ glowIntensity: 2.5, roughness: 0.5, metalness: 0.5, gameplay: true });
  const gh = new Geo();
  gh.wedge(3.6, 2.2, 1.4, 4.0, { y: -0.9, color: M });
  gh.box(4.2, 0.6, 1.6, { y: 0.2, z: -1.4, color: P.plate });
  gh.box(0.4, 0.4, 0.4, { x: 1.2, y: 1.0, z: -0.8, color: 0xffc46b, glow: 1 });
  const gunYaw = new THREE.Group();
  gunYaw.position.set(50, 13, 0);
  const headMesh = new THREE.Mesh(gh.build(), gunMat);
  headMesh.castShadow = true;
  const gb = new Geo();
  gb.tube(0.5, 6.2, 10, { color: D }, 0.62);
  gb.box(1.3, 1.3, 1.6, { z: 0.6, color: M });
  gb.box(1.4, 0.9, 0.9, { z: 6.0, color: M });
  gb.box(0.18, 0.18, 4.4, { y: 0.62, z: 3.2, color: 0xffc46b, glow: 1 });
  const gunBarrel = new THREE.Mesh(gb.build(), gunMat);
  gunBarrel.position.set(0, 0.2, 0.6);
  gunBarrel.castShadow = true;
  gunYaw.add(headMesh, gunBarrel);
  gunYaw.rotation.y = -Math.PI / 2;

  const model = new THREE.Group();
  model.position.set(-MODEL_GATE.x, 0, -MODEL_GATE.z);
  model.add(body, gunYaw);
  const group = new THREE.Group();
  group.add(model);
  const tmp = new THREE.Vector3();
  const f: Fortress = {
    group, gunYaw, gunBarrel, gunMat, mat, model, extraGates: null,
    muzzle(out) {
      tmp.set(0, 0, 6.6);
      gunBarrel.updateWorldMatrix(true, false);
      return out.copy(tmp).applyMatrix4(gunBarrel.matrixWorld);
    },
  };
  placeFortress(f, map);
  return f;
}

// Burrower render model (PHASE3 §P3-C). A long, low, rock-plated grub driven by a spinning spiral drill: the only
// ground unit with a pointed nose. While burrowed (untargetable, sim `e.burrowed`) its body is hidden and a travelling
// sand mound with the drill tip churning through it marks the tunnel; on surfacing the body bursts up out of the ground.
//
// Hiding the body: EnemyViews always draws the body instance, so the parts builder finds this type's body mesh (tagged
// through geometry userData) and, for each put(), rewrites that instance (same order as EnemyViews' body puts).
import * as THREE from 'three';
import { ENEMY_CAP } from '../../../sim/constants';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel, EnemyParts } from '../types';
import { K, PartBatch } from './p3cKit';

const BODY_TAG = 'p3cBurrowerBody';
const DRILL_Z = 1.55;
const DRILL_Y = 0.55;
const RISE_S = 0.4;
const ROCK = 0x6b4a3a;
const FWD = new THREE.Vector3(0, 0, 1);

function drillGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.add(new THREE.ConeGeometry(0.55, 1.4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.7), { color: P.steel });
  for (let i = 0; i < 4; i++) { // spiral flutes
    const a = (i / 4) * Math.PI * 2;
    g.box(0.08, 0.5, 0.9, { x: Math.cos(a) * 0.3, y: Math.sin(a) * 0.3, z: 0.55, rz: a, ry: 0.35, color: P.brass });
  }
  g.cyl(0.6, 0.6, 0.18, 10, { rx: Math.PI / 2, color: P.dark });
  g.sphere(0.1, { z: 1.42, color: P.seam, glow: 1.4 });
  return g.build();
}

function moundGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.add(new THREE.IcosahedronGeometry(1, 1).scale(1.05, 0.4, 1.5), { color: P.sand });
  g.add(new THREE.IcosahedronGeometry(1, 1).scale(0.7, 0.25, 0.9), { z: -1.4, y: -0.05, color: P.sandDark });
  for (const [x, z, r] of [[0.7, 0.3, 0.28], [-0.6, -0.4, 0.22], [0.3, -0.9, 0.2], [-0.35, 0.8, 0.25]] as const) {
    g.octa(r, { x, y: 0.28, z, color: ROCK });
  }
  return g.build();
}

interface Seen { surfacedAt: number; burrowed: boolean; frame: number }

function burrowerParts(scene: THREE.Scene, material: THREE.Material): EnemyParts {
  const body = scene.children.find((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.geometry.userData[BODY_TAG] === true);
  const drills = new PartBatch(scene, drillGeometry(), material, ENEMY_CAP, { shadow: true });
  const mounds = new PartBatch(scene, moundGeometry(), material, ENEMY_CAP, { shadow: false });
  const seen = new Map<number, Seen>();
  let idx = 0;
  let frame = 0;
  const bm = new THREE.Matrix4();
  const base = new THREE.Matrix4();
  return {
    begin() {
      idx = 0;
      frame++;
      drills.begin();
      mounds.begin();
      if (frame % 120 === 0) for (const [id, v] of seen) if (frame - v.frame > 60) seen.delete(id);
    },
    put(e, m, color, flash, time) {
      const i = idx++;
      let st = seen.get(e.id);
      if (!st) { st = { surfacedAt: e.burrowed ? -1 : -1e9, burrowed: e.burrowed, frame }; seen.set(e.id, st); }
      if (st.burrowed && !e.burrowed) st.surfacedAt = time;
      st.burrowed = e.burrowed;
      st.frame = frame;
      const canEdit = body !== undefined && i < body.instanceMatrix.count;
      const spin = time * (e.burrowed ? 22 : 14);
      if (e.burrowed) {
        if (canEdit) body.setMatrixAt(i, K.zero);
        // travelling mound on the ground: body yaw, world scale, a restless churn
        K.p.setFromMatrixPosition(m).setY(-0.08 + Math.abs(Math.sin(time * 7 + e.id)) * 0.08);
        K.q.setFromRotationMatrix(bm.extractRotation(m));
        base.compose(K.p, K.q, K.s.set(1, 1, 1));
        const churn = 1 + Math.sin(time * 11 + e.id) * 0.06;
        K.m.multiplyMatrices(base, K.m2.makeScale(churn, churn, 1));
        mounds.add(K.m, K.c.setRGB(1, 0.95, 0.9));
        // drill tip breaking the surface at the mound's nose
        K.m2.compose(K.p.set(0, -0.15, 1.05), K.q.setFromAxisAngle(FWD, spin), K.s.set(0.8, 0.8, 0.8));
        K.m.multiplyMatrices(base, K.m2);
        drills.add(K.m, color, 0);
        return;
      }
      // surfacing: burst up out of the ground over RISE_S
      const k = Math.min(1, (time - st.surfacedAt) / RISE_S);
      let bodyM = m;
      if (k < 1) {
        const ease = 1 - (1 - k) * (1 - k);
        bm.makeTranslation(0, (ease - 1) * 1.6 + Math.sin(k * Math.PI) * 0.5, 0).multiply(m);
        bodyM = bm;
        if (canEdit) body.setMatrixAt(i, bm);
      }
      K.p.set(0, DRILL_Y, DRILL_Z);
      K.q.setFromAxisAngle(FWD, spin);
      K.m2.compose(K.p, K.q, K.s.set(1, 1, 1));
      K.m.multiplyMatrices(bodyM, K.m2);
      drills.add(K.m, color, flash);
    },
    end() { drills.end(); mounds.end(); },
  };
}

export const BURROWER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    // three tapering segments, nose forward (+Z)
    const segs: [number, number, number][] = [[0.75, 1.3, 0.9], [-0.25, 1.45, 1.0], [-1.2, 1.15, 0.8]];
    for (const [z, w, h] of segs) {
      g.box(w, h * 0.75, 1.0, { y: h * 0.45, z, color: P.chitin });
      g.wedge(w + 0.15, h * 0.35, h * 0.25, 0.9, { y: h * 0.8, z, color: ROCK }); // rock plate
      g.box(w + 0.25, 0.1, 0.14, { y: h * 0.55, z: z - 0.5, color: P.seam, glow: 0.9 });
    }
    // drill collar + intake glow (the drill itself spins as a part)
    g.cyl(0.7, 0.8, 0.4, 10, { rx: Math.PI / 2, y: DRILL_Y, z: 1.3, color: P.metal });
    g.cyl(0.5, 0.5, 0.06, 10, { rx: Math.PI / 2, y: DRILL_Y, z: 1.5, color: P.seam, glow: 1.3 });
    // digging claws
    for (const side of [1, -1]) {
      g.box(0.2, 0.5, 0.8, { x: side * 0.8, y: 0.25, z: 0.9, rz: side * 0.3, color: P.metal });
      g.box(0.18, 0.2, 0.5, { x: side * 0.85, y: 0.08, z: -0.6, color: P.body });
    }
    const geo = g.build();
    geo.userData[BODY_TAG] = true;
    return geo;
  },
  tint: 0xffe4cc,
  scale: 1.15,
  bob: (ph) => Math.sin(ph * 6) * 0.05, // low undulating crawl
  parts: burrowerParts,
};

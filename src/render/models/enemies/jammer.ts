// Jammer render model (PHASE3 §P3-C). A tall, spindly stilt-walker carrying a spinning violet dish on a mast: the
// tallest thin silhouette among the ground units. Its range aura is drawn on the ground at its true sim radius
// (JAMMER_AURA.radius) with a sonar sweep, so players can see which turrets it is choking.
import * as THREE from 'three';
import { ENEMY_CAP } from '../../../sim/constants';
import { JAMMER_AURA } from '../../../sim/data/enemies/jammer';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel, EnemyParts } from '../types';
import { K, PartBatch, energyMaterial, paint } from './p3cKit';

const VIOLET = 0xc07bff;
const MAST_Y = 3.05;
const eul = new THREE.Euler(0, 0, 0, 'YXZ');

function dishGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const dish = new THREE.CylinderGeometry(0.95, 0.35, 0.3, 10, 1, true);
  g.add(dish, { rx: -1.1, z: 0.15, color: P.steel });
  g.cyl(0.36, 0.36, 0.08, 10, { rx: -1.1, z: -0.02, y: -0.06, color: P.dark });
  g.tube(0.05, 0.75, 5, { color: P.metal, rx: 0.45 }); // feed horn
  g.sphere(0.16, { y: 0.34, z: 0.68, color: VIOLET, glow: 1.6 });
  g.box(0.2, 0.2, 0.3, { z: -0.2, color: P.metal });
  return g.build();
}

function ringGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(paint(new THREE.RingGeometry(0.955, 1.0, 64).rotateX(-Math.PI / 2), VIOLET, 0.9));
  parts.push(paint(new THREE.RingGeometry(0.0, 0.955, 64, 1).rotateX(-Math.PI / 2), VIOLET, 0.035));
  for (let i = 0; i < 16; i++) { // tick marks on the rim
    const a = (i / 16) * Math.PI * 2;
    const tick = new THREE.PlaneGeometry(0.02, 0.08).rotateX(-Math.PI / 2).translate(0, 0, -0.92).rotateY(a);
    parts.push(paint(tick, VIOLET, 0.8));
  }
  return mergeAll(parts);
}

function sweepGeometry(): THREE.BufferGeometry {
  return paint(new THREE.RingGeometry(0.9, 1.0, 48).rotateX(-Math.PI / 2), VIOLET, 0.7);
}

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of list) n += g.attributes.position!.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    const ng = g.index ? g.toNonIndexed() : g;
    pos.set(ng.attributes.position!.array as Float32Array, o * 3);
    col.set(ng.attributes.color!.array as Float32Array, o * 3);
    o += ng.attributes.position!.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function jammerParts(scene: THREE.Scene, material: THREE.Material): EnemyParts {
  const dishes = new PartBatch(scene, dishGeometry(), material, ENEMY_CAP, { shadow: true });
  const energy = energyMaterial();
  const rings = new PartBatch(scene, ringGeometry(), energy, ENEMY_CAP, { flash: false, order: 14 });
  const sweeps = new PartBatch(scene, sweepGeometry(), energy, ENEMY_CAP, { flash: false, order: 14 });
  const R = JAMMER_AURA.radius;
  return {
    begin() { dishes.begin(); rings.begin(); sweeps.begin(); },
    put(e, body, color, flash, time) {
      // dish: spins on the mast, with a nodding scan
      K.p.set(0, MAST_Y, 0);
      K.q.setFromEuler(eul.set(Math.sin(time * 1.7 + e.id) * 0.25, time * 2.6 + e.id, 0, 'YXZ'));
      K.s.set(1, 1, 1);
      K.m2.compose(K.p, K.q, K.s);
      K.m.multiplyMatrices(body, K.m2);
      dishes.add(K.m, color, flash);
      // aura on the ground at the sim radius (world scale: no body scale / yaw)
      K.p.setFromMatrixPosition(body);
      K.p.y = 0.14;
      const breathe = 0.75 + 0.25 * Math.sin(time * 3 + e.id);
      K.m.compose(K.p, K.q.identity(), K.s.set(R, 1, R));
      rings.add(K.m, K.c.setScalar(breathe));
      const k = (time * 0.7 + e.id * 0.37) % 1; // sonar sweep: expands and fades
      K.p.y = 0.16;
      K.m.compose(K.p, K.q, K.s.set(R * k, 1, R * k));
      sweeps.add(K.m, K.c.setScalar((1 - k) * 1.2));
    },
    end() { dishes.end(); rings.end(); sweeps.end(); },
  };
}

export const JAMMER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    // stilt legs
    for (const side of [1, -1]) {
      g.box(0.18, 1.5, 0.18, { x: side * 0.42, y: 0.75, z: 0.1, rz: side * 0.12, color: P.body });
      g.box(0.45, 0.12, 0.6, { x: side * 0.5, y: 0.06, z: 0.15, color: P.metal });
    }
    // narrow torso + spine mast
    g.wedge(0.9, 0.9, 0.7, 0.7, { y: 1.45, color: P.chitin });
    g.box(0.5, 0.08, 0.1, { y: 1.95, z: 0.36, color: P.seam, glow: 1 });
    g.box(0.2, 0.9, 0.2, { y: 2.55, color: P.metal });
    // emitter coils on the mast
    for (const y of [2.25, 2.55, 2.85]) g.torus(0.2, 0.05, { y, color: VIOLET, glow: 1.2 }, 8);
    // back battery packs
    g.box(0.35, 0.6, 0.3, { x: 0.3, y: 1.7, z: -0.45, color: P.steel });
    g.box(0.35, 0.6, 0.3, { x: -0.3, y: 1.7, z: -0.45, color: P.steel });
    return g.build();
  },
  tint: 0xf0e4ff,
  scale: 1.15,
  bob: (ph) => Math.abs(Math.sin(ph * 5)) * 0.14, // stilted gait
  parts: jammerParts,
};

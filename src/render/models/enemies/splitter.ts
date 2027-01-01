// Splitter render model (PHASE3 §P3-C). A squat brood-carrier: six splayed legs under a round chitin core, with four
// swollen, throbbing pods strapped on its back, one per scuttler it releases on death. Silhouette: a lumpy cluster,
// lower and rounder than the raider, wider than the scuttler. The pods glow hotter as the body takes damage.
import * as THREE from 'three';
import { ENEMY_CAP } from '../../../sim/constants';
import { SPLITTER_CHILDREN } from '../../../sim/data/enemies/splitter';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel, EnemyParts } from '../types';
import { K, PartBatch } from './p3cKit';

/** Pod anchors on the back (model space, before the enemy scale). */
const PODS: [number, number, number][] = [[0.42, 1.28, 0.05], [-0.42, 1.28, 0.05], [0.36, 1.12, -0.62], [-0.36, 1.12, -0.62]];

function podGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.sphere(0.4, { color: P.bodyHi }, 1);
  g.torus(0.36, 0.05, { y: -0.02, color: P.seam, glow: 1 }, 10);
  g.box(0.22, 0.08, 0.1, { y: 0.1, z: 0.36, color: P.seam, glow: 1.2 }); // the child's eye slit
  g.cyl(0.14, 0.2, 0.22, 6, { y: -0.4, color: P.body });
  return g.build();
}

function pods(scene: THREE.Scene, material: THREE.Material): EnemyParts {
  const batch = new PartBatch(scene, podGeometry(), material, ENEMY_CAP * SPLITTER_CHILDREN, { shadow: true });
  return {
    begin: () => batch.begin(),
    put(e, body, color, flash, time) {
      const hurt = 1 - Math.max(0, e.hp / e.maxHp);
      const rate = 5 + hurt * 9; // restless as it nears bursting
      for (let i = 0; i < PODS.length; i++) {
        const [x, y, z] = PODS[i]!;
        const throb = 1 + Math.sin(time * rate + i * 1.7 + e.id) * (0.06 + hurt * 0.1);
        K.p.set(x, y, z);
        K.s.set(throb, throb * (1 - (throb - 1) * 0.6), throb);
        K.m2.compose(K.p, K.q.identity(), K.s);
        K.m.multiplyMatrices(body, K.m2);
        batch.add(K.m, color, Math.max(flash, hurt * 0.55 * (0.5 + 0.5 * Math.sin(time * rate * 1.3 + i))));
      }
    },
    end: () => batch.end(),
  };
}

export const SPLITTER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    // splayed legs (three pairs, raked outwards)
    for (const [z, rake] of [[0.55, 0.35], [0, 0], [-0.55, -0.35]] as const) {
      for (const side of [1, -1]) {
        g.box(1.0, 0.14, 0.16, { x: side * 0.85, y: 0.42, z, ry: side * rake, rz: side * -0.35, color: P.body });
        g.box(0.14, 0.5, 0.14, { x: side * 1.32, y: 0.2, z: z + side * rake * 0.3, color: P.body });
      }
    }
    g.wedge(1.3, 0.5, 0.35, 1.7, { y: 0.35, color: P.body }); // belly plate
    g.sphere(0.78, { y: 0.9, z: -0.15, color: P.chitin }, 1); // brood core
    // glowing fracture lines where the pods will tear free
    g.box(0.08, 0.5, 1.2, { y: 1.2, z: -0.3, color: P.seam, glow: 1 });
    g.box(1.2, 0.5, 0.08, { y: 1.15, z: -0.3, color: P.seam, glow: 0.8 });
    // head + mandibles
    g.box(0.7, 0.45, 0.55, { y: 0.72, z: 0.85, color: P.chitin });
    g.box(0.5, 0.1, 0.1, { y: 0.82, z: 1.13, color: P.seam, glow: 1 });
    g.box(0.12, 0.12, 0.45, { x: 0.24, y: 0.55, z: 1.25, ry: -0.3, color: P.metal });
    g.box(0.12, 0.12, 0.45, { x: -0.24, y: 0.55, z: 1.25, ry: 0.3, color: P.metal });
    return g.build();
  },
  tint: 0xffd0c0,
  scale: 1.15,
  bob: (ph) => Math.abs(Math.sin(ph * 9)) * 0.12, // heavy waddle
  parts: pods,
};

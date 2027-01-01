// Jammer render model — RESERVED STUB (P3-0, placeholder block). P3-C owns this file: distinct silhouette, optional
// `parts` for animated pieces (see render/models/types.ts).
import type * as THREE from 'three';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel } from '../types';

export const JAMMER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    g.box(1.2, 1.8, 1.2, { y: 0.9, color: P.chitin });
    g.box(0.72, 0.14, 0.12, { y: 1.44, z: 0.6, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xe0d0ff,
  scale: 1.15,
};

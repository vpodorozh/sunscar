// Bulwark render model — RESERVED STUB (P3-0, placeholder block). P3-C owns this file: distinct silhouette, optional
// `parts` for animated pieces (see render/models/types.ts).
import type * as THREE from 'three';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel } from '../types';

export const BULWARK_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    g.box(2.6, 2.0, 1.6, { y: 1.0, color: P.chitin });
    g.box(1.56, 0.14, 0.12, { y: 1.6, z: 0.8, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xd0e8ff,
  scale: 1.2,
};

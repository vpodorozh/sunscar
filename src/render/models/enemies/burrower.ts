// Burrower render model — RESERVED STUB (P3-0, placeholder block). P3-C owns this file: distinct silhouette, optional
// `parts` for animated pieces (see render/models/types.ts).
import type * as THREE from 'three';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel } from '../types';

export const BURROWER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    g.box(1.6, 0.9, 2.2, { y: 0.45, color: P.chitin });
    g.box(0.96, 0.14, 0.12, { y: 0.72, z: 1.1, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xffe0c0,
  scale: 1.15,
};

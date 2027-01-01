// Sand Colossus render model — RESERVED STUB (P3-0, placeholder block). P3-E owns this file: distinct silhouette, optional
// `parts` for animated pieces (see render/models/types.ts).
import type * as THREE from 'three';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel } from '../types';

export const COLOSSUS_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    g.box(5.0, 6.0, 5.0, { y: 3.0, color: P.chitin });
    g.box(3.0, 0.14, 0.12, { y: 4.8, z: 2.5, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xffffff,
  scale: 1.2,
};

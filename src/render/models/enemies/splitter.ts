// Splitter render model — RESERVED STUB (P3-0, placeholder block). P3-C owns this file: distinct silhouette, optional
// `parts` for animated pieces (see render/models/types.ts).
import type * as THREE from 'three';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel } from '../types';

export const SPLITTER_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    g.box(1.6, 1.2, 1.8, { y: 0.6, color: P.chitin });
    g.box(0.96, 0.14, 0.12, { y: 0.96, z: 0.9, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xffc0a0,
  scale: 1.15,
};

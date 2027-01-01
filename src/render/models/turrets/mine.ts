// Mine Layer render model — RESERVED STUB (P3-0, placeholder silhouette). P3-B owns this file.
import * as THREE from 'three';
import type { Branch } from '../../../sim/types';
import type { TurretParts } from '../../geometry/builders';
import { BRANCH_ACCENT, Geo, P } from '../../geometry/geo';
import type { TurretModel } from '../types';

const ACCENT = 0xb8ff5a;

export const MINE_MODEL: TurretModel = {
  accent: ACCENT,
  parts(level: number, branch: Branch | null): TurretParts {
    const acc = branch ? BRANCH_ACCENT[branch] : ACCENT;
    const g = new Geo();
    g.cyl(1.3, 1.5, 1.0, 8, { y: 0, color: P.metal });
    for (let i = 0; i < 2 + level; i++) {
      const a = (i / (2 + level)) * Math.PI * 2;
      g.cyl(0.35, 0.35, 0.3, 8, { x: Math.cos(a) * 0.9, y: 0.65, z: Math.sin(a) * 0.9, color: acc, glow: 0.9 });
    }
    return { head: g.build(), headY: 1.2, yaw: false, muzzles: [new THREE.Vector3(0, 0.8, 0)], recoil: 0, glowColor: acc, height: 2 };
  },
};

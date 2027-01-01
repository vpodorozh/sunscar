// Rail Driver render model — RESERVED STUB (P3-0, placeholder silhouette). P3-B owns this file.
import * as THREE from 'three';
import type { Branch } from '../../../sim/types';
import type { TurretParts } from '../../geometry/builders';
import { BRANCH_ACCENT, Geo, P } from '../../geometry/geo';
import type { TurretModel } from '../types';

const ACCENT = 0xff5a7a;

export const RAIL_MODEL: TurretModel = {
  accent: ACCENT,
  parts(level: number, branch: Branch | null): TurretParts {
    const acc = branch ? BRANCH_ACCENT[branch] : ACCENT;
    const g = new Geo();
    g.box(2.0, 0.9, 2.4, { y: -0.2, color: P.metal });
    g.box(0.35, 0.35, 5 + level * 0.4, { x: 0.3, y: 0.3, z: 2.4, color: P.dark, recoil: 1 });
    g.box(0.35, 0.35, 5 + level * 0.4, { x: -0.3, y: 0.3, z: 2.4, color: P.dark, recoil: 1 });
    g.box(0.12, 0.12, 4.6, { y: 0.55, z: 2.4, color: acc, glow: 1.2, recoil: 1 });
    return { head: g.build(), headY: 1.5, yaw: true, muzzles: [new THREE.Vector3(0, 0.3, 5.2 + level * 0.4)], recoil: 0.5, glowColor: acc, height: 2.4 };
  },
};

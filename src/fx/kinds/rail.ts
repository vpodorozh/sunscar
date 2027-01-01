// Rail Driver fx (fire + Shockline strip) — RESERVED STUB (P3-0, placeholder beam). P3-B owns this file.
import * as THREE from 'three';
import type { ProjectileFx, TurretFx } from './types';

const mz = new THREE.Vector3();

export const RAIL_FX: TurretFx = {
  onFire(api, e) {
    if (!api.turrets.fire(e.turretId, mz)) return;
    api.beam(mz.x, mz.y, mz.z, e.tx, 1.2, e.tz, 0.8, 0.18, 0xff5a7a, 4, 0.8);
  },
};

export const RAIL_STRIP_FX: ProjectileFx = {};

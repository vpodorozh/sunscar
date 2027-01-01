// 'rail' projectile render model (PHASE3 §P3-B): the Shockline burning strip. It is drawn entirely by fx (ground
// scorch + flames along the segment, fx/kinds/rail.ts), so the shared instanced glow is parked under the terrain.
import type { ProjectileModel } from '../types';

export const RAIL_PROJECTILE: ProjectileModel = {
  color: 0xc07bff,
  size: 0.01,
  height: () => -20,
};

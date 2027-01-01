// 'mine' projectile render model — RESERVED STUB (P3-0). P3-B owns this file. Stationary mine: give it a low `height` and a pulse in fx.
import type { ProjectileModel } from '../types';

export const MINE_PROJECTILE: ProjectileModel = {
  color: 0xb8ff5a,
  size: 0.6,
  height: () => 0.4,
};

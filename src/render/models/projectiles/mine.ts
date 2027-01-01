// 'mine' projectile render model (PHASE3 §P3-B). In flight: a lob from the launcher (arc peaking ~4.5 u). Armed: a
// low glowing puck sitting on the lane; fx/kinds/mine.ts adds the blink and the landing ring.
import { MINE_ARM_TIME } from '../../../sim/data/turrets/mine';
import type { ProjectileModel } from '../types';

export const MINE_PROJECTILE: ProjectileModel = {
  color: 0xb8ff5a,
  size: 0.5,
  height: (pr) => {
    const ft = pr.flightTime || MINE_ARM_TIME;
    if (pr.t >= ft) return 0.3;
    const k = pr.t / ft;
    return 2.2 * (1 - k) + 0.3 * k + 9 * k * (1 - k);
  },
};

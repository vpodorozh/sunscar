// Flak shell + Seeker missile detonation (moved verbatim from sim/projectiles.ts in P3-0).
import { applySplash } from '../../damage';
import type { ProjectileKindDef } from '../types';

export const FLAK_SHELL: ProjectileKindDef = {
  detonate(s, p) {
    const st = p.stats;
    return applySplash(s, p.tx, p.tz, st.splash ?? 0, st.damage, {
      src: 'flak', turretId: p.ownerId, hitAir: true, hitGround: true, airMult: st.airMult,
    });
  },
};

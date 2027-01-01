// Bastion Cannon shell detonation (moved verbatim from sim/projectiles.ts in P3-0).
import { CANNON_KNOCKBACK } from '../../data/abilities';
import { applySplash } from '../../damage';
import type { ProjectileKindDef } from '../types';

export const CANNON_SHELL: ProjectileKindDef = {
  detonate(s, p) {
    const st = p.stats;
    return applySplash(s, p.tx, p.tz, st.splash ?? 0, st.damage, {
      src: 'cannon', turretId: -1, hitAir: true, hitGround: true, knockback: CANNON_KNOCKBACK,
    });
  },
};

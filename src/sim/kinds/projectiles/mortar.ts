// Mortar shell + Cluster bomblet detonation (moved verbatim from sim/projectiles.ts in P3-0).
import { applySplash } from '../../damage';
import type { ProjectileKindDef } from '../types';

export const MORTAR_SHELL: ProjectileKindDef = {
  detonate(s, p) {
    const st = p.stats;
    return applySplash(s, p.tx, p.tz, st.splash ?? 0, st.damage, {
      src: 'mortar', turretId: p.ownerId, hitAir: false, hitGround: true,
      armorPierce: st.armorPierce, knockback: st.knockback, stun: st.stun,
    });
  },
};

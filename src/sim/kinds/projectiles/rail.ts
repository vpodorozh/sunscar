// 'rail' projectile (Shockline burning strip) — RESERVED STUB (P3-0). P3-B owns this file.
// Contract (sim/kinds/types.ts ProjectileKindDef): `update` keeps the strip alive for st.strip.duration (p.t counts
// up) and applies DoT to ground enemies within st.strip.width of the segment (p.ox,p.oz)→(p.tx,p.tz) each step via
// applyDamage(…, { src: 'rail', turretId: p.ownerId }); return true when it expires. `detonate` returns 0 kills.
import type { ProjectileKindDef } from '../types';

export const RAIL_STRIP: ProjectileKindDef = {
  update: () => true,
  detonate: () => 0,
};

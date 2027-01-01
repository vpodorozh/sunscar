// 'mine' projectile — RESERVED STUB (P3-0). P3-B owns this file.
// Contract: stationary at (p.x, p.z) = (p.tx, p.tz); `update` returns true when a ground enemy is within
// st.mines.trigger (or a chain detonation marked it via p.data). `detonate` applies splash (src 'mine'), marks other
// mines within st.mines.chainRadius for chain detonation with st.mines.chainBonus, and, with st.tremorRadius, calls
// BOSSES[e.type]?.forceSurface(s, e) on burrowed bosses in radius. Returns kills.
import type { ProjectileKindDef } from '../types';

export const MINE_CHARGE: ProjectileKindDef = {
  update: () => true,
  detonate: () => 0,
};

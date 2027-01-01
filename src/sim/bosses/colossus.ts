// Sand Colossus behaviour — RESERVED STUB (P3-0). P3-E owns this file.
// Contract: BossBehavior in sim/kinds/types.ts. update() runs at step 3 for every live colossus; onHit(s, e, dmg, hit)
// gates core damage behind three plates (keep plate HP in e.data: p0/p1/p2) and emits { t: 'plateBreak' }; pods:
// spawnEnemy(s, 'scuttler', e.lane, e.wave, 1, dist) at a lane distance ahead, with { t: 'podLaunch' }. Never burrows,
// so forceSurface stays absent. Stun is capped by applyStun like every boss.
import type { BossBehavior } from '../kinds/types';

export const COLOSSUS_BOSS: BossBehavior = {
  update(_s, e, dt) { e.cycleT += dt; },
};

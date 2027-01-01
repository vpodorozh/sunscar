// Leviathan burrow / surface cycle and turret stun (DESIGN §5.1; moved verbatim from sim/boss.ts in P3-0).
import { LEVIATHAN_CYCLE as BOSS } from '../data/enemies';
import { emit } from '../events';
import { dist2 } from '../math';
import type { Enemy, GameState } from '../types';
import type { BossBehavior } from '../kinds/types';

/** Surface now: event + stun every turret in the stun radius. */
function surface(s: GameState, e: Enemy): void {
  e.burrowed = false;
  emit(s, { t: 'bossSurface', id: e.id, x: e.x, z: e.z });
  const r2 = BOSS.stunRadius * BOSS.stunRadius;
  for (const t of s.turrets) {
    if (dist2(t.x, t.z, e.x, e.z) <= r2) {
      t.stunT = Math.max(t.stunT, BOSS.stunDuration);
      emit(s, { t: 'turretStun', turretId: t.id, duration: BOSS.stunDuration });
    }
  }
}

export const LEVIATHAN_BOSS: BossBehavior = {
  update(s, e, dt) {
    e.cycleT += dt;
    if (e.burrowed) {
      if (e.cycleT >= BOSS.burrowTime) {
        e.cycleT -= BOSS.burrowTime;
        surface(s, e);
      }
    } else if (e.cycleT >= BOSS.surfaceTime) {
      e.cycleT -= BOSS.surfaceTime;
      e.burrowed = true;
      e.stunT = 0;
      emit(s, { t: 'bossBurrow', id: e.id, x: e.x, z: e.z });
    }
  },
  /** Tremor Charge (P3-B): a burrowed Leviathan surfaces at once and starts a full surfaced phase. */
  forceSurface(s, e) {
    if (!e.burrowed || e.hp <= 0) return false;
    e.cycleT = 0;
    surface(s, e);
    return true;
  },
};

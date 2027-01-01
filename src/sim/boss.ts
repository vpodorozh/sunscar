// Leviathan burrow/surface cycle and turret stun (DESIGN §5.1).
import { BOSS, ENEMIES } from './data/enemies';
import { emit } from './events';
import { dist2 } from './math';
import type { GameState } from './types';

export function updateBosses(s: GameState, dt: number): void {
  for (const e of s.enemies) {
    if (!ENEMIES[e.type].boss || e.hp <= 0) continue;
    e.cycleT += dt;
    if (e.burrowed) {
      if (e.cycleT >= BOSS.burrowTime) {
        e.cycleT -= BOSS.burrowTime;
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
    } else if (e.cycleT >= BOSS.surfaceTime) {
      e.cycleT -= BOSS.surfaceTime;
      e.burrowed = true;
      e.stunT = 0;
      emit(s, { t: 'bossBurrow', id: e.id, x: e.x, z: e.z });
    }
  }
}

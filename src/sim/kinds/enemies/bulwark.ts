// Bulwark hooks (PHASE3 §P3-C). The Bulwark projects a frontal energy wall (HP in e.data.wall, BULWARK_WALL.hpFrac of
// its wave-scaled max HP, set on spawn). interceptDamage runs for every hit on ANOTHER enemy (sim/damage.ts): a direct
// hit on a ground enemy marching up to BULWARK_WALL.depth behind it on the same lane, fired from inside the wall's
// frontal arc, is absorbed by the wall until the wall breaks. Splash hits and shots from the side / behind go around.
// Emits { t: 'wallHit' } per absorbed hit (wallHp 0 = the wall shattered).
import { BULWARK_WALL } from '../../data/enemies/bulwark';
import { ENEMIES } from '../../data/enemies';
import { emit } from '../../events';
import { laneOf } from '../../map';
import { directionAt } from '../../path';
import type { Vec2 } from '../../types';
import type { EnemyHooks } from '../types';

const tmpDir: Vec2 = { x: 0, z: 0 };

export const BULWARK_HOOKS: EnemyHooks = {
  onSpawn(_s, e) {
    const wall = e.maxHp * BULWARK_WALL.hpFrac;
    e.data = { wall, wallMax: wall };
  },

  interceptDamage(s, self, target, dmg, hit) {
    const wall = self.data?.wall ?? 0;
    if (wall <= 0 || self.burrowed) return dmg;
    if (hit.splash || (hit.falloff !== undefined && hit.falloff !== 1)) return dmg; // splash goes around the wall
    if (target.lane !== self.lane || ENEMIES[target.type].flying) return dmg;
    const behind = self.dist - target.dist;
    if (behind <= 0 || behind > BULWARK_WALL.depth) return dmg; // in front of the wall, or out of its shadow
    // the shooter must stand inside the wall's frontal arc (player abilities: treated as frontal, from the fortress)
    const shooter = hit.turretId >= 0 ? s.turrets.find((t) => t.id === hit.turretId) : undefined;
    if (shooter) {
      const dx = shooter.x - self.x;
      const dz = shooter.z - self.z;
      const l = Math.hypot(dx, dz);
      if (l > 1e-6) {
        const f = directionAt(laneOf(s, self.lane), self.dist, tmpDir);
        if ((dx * f.x + dz * f.z) / l < BULWARK_WALL.frontCos) return dmg; // flanked
      }
    }
    const absorbed = Math.min(dmg, wall);
    const left = wall - absorbed;
    self.data!.wall = left;
    emit(s, { t: 'wallHit', id: self.id, x: self.x, z: self.z, dmg: absorbed, wallHp: left });
    return dmg - absorbed;
  },
};

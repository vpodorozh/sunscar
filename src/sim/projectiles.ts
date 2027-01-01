// Mortar shells, bomblets, flak shells, seeker missiles, cannon shells.
import { CANNON_KNOCKBACK } from './data/abilities';
import { applySplash } from './damage';
import { findEnemy } from './enemies';
import { emit } from './events';
import { isTargetable } from './targeting';
import type { GameState, Projectile, TurretLevelStats } from './types';

const MAX_HOMING_LIFE = 4;

export function spawnProjectile(
  s: GameState, kind: Projectile['kind'], ownerId: number, ox: number, oz: number,
  tx: number, tz: number, targetId: number, flightTime: number, speed: number, stats: TurretLevelStats,
): Projectile {
  const p: Projectile = { id: s.nextId++, kind, ownerId, x: ox, z: oz, ox, oz, tx, tz, targetId, t: 0, flightTime, speed, stats };
  s.projectiles.push(p);
  return p;
}

/** Step 7: advance all projectiles; detonate on arrival. */
export function updateProjectiles(s: GameState, dt: number): void {
  const list = s.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    p.t += dt;
    let arrived = false;
    if (p.speed > 0) {
      // homing
      if (p.targetId >= 0) {
        const e = findEnemy(s, p.targetId);
        if (e && isTargetable(e)) { p.tx = e.x; p.tz = e.z; }
        else p.targetId = -1;
      }
      const dx = p.tx - p.x;
      const dz = p.tz - p.z;
      const d = Math.hypot(dx, dz);
      const stepLen = p.speed * dt;
      if (d <= stepLen || p.t >= MAX_HOMING_LIFE) {
        p.x = p.tx; p.z = p.tz; arrived = true;
      } else {
        p.x += (dx / d) * stepLen;
        p.z += (dz / d) * stepLen;
      }
    } else {
      const k = Math.min(1, p.t / p.flightTime);
      p.x = p.ox + (p.tx - p.ox) * k;
      p.z = p.oz + (p.tz - p.oz) * k;
      arrived = p.t >= p.flightTime;
    }
    if (arrived) {
      detonate(s, p);
      const last = list.pop()!;
      if (i < list.length) list[i] = last;
    }
  }
}

function detonate(s: GameState, p: Projectile): void {
  const st = p.stats;
  const r = st.splash ?? 0;
  let kills = 0;
  switch (p.kind) {
    case 'mortar':
    case 'bomblet':
      kills = applySplash(s, p.tx, p.tz, r, st.damage, {
        src: 'mortar', turretId: p.ownerId, hitAir: false, hitGround: true,
        armorPierce: st.armorPierce, knockback: st.knockback, stun: st.stun,
      });
      break;
    case 'flak':
    case 'missile':
      kills = applySplash(s, p.tx, p.tz, r, st.damage, {
        src: 'flak', turretId: p.ownerId, hitAir: true, hitGround: true, airMult: st.airMult,
      });
      break;
    case 'cannon':
      kills = applySplash(s, p.tx, p.tz, r, st.damage, {
        src: 'cannon', turretId: -1, hitAir: true, hitGround: true, knockback: CANNON_KNOCKBACK,
      });
      break;
  }
  emit(s, { t: 'explode', x: p.tx, z: p.tz, r, kind: p.kind, kills });
}

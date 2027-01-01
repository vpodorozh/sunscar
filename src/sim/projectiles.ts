// Projectile motion and detonation loop. Per-kind detonation / custom motion: sim/kinds/projectiles (PHASE3 §P3-0).
import { findEnemy } from './enemies';
import { emit } from './events';
import { PROJECTILE_KINDS } from './kinds/projectiles';
import { isTargetable } from './targeting';
import type { GameState, Projectile, ProjectileKind, TurretLevelStats } from './types';

const MAX_HOMING_LIFE = 4;

export function spawnProjectile(
  s: GameState, kind: ProjectileKind, ownerId: number, ox: number, oz: number,
  tx: number, tz: number, targetId: number, flightTime: number, speed: number, stats: TurretLevelStats,
): Projectile {
  const p: Projectile = { id: s.nextId++, kind, ownerId, x: ox, z: oz, ox, oz, tx, tz, targetId, t: 0, flightTime, speed, stats };
  s.projectiles.push(p);
  return p;
}

/** Default motion: homing at `speed` (speed > 0) or a timed lob over `flightTime`. Returns true on arrival. */
export function defaultMotion(s: GameState, p: Projectile, dt: number): boolean {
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
  return arrived;
}

/** Step 7: advance all projectiles; detonate on arrival (kind registry). */
export function updateProjectiles(s: GameState, dt: number): void {
  const list = s.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    p.t += dt;
    const kind = PROJECTILE_KINDS[p.kind];
    const arrived = kind.update ? kind.update(s, p, dt) : defaultMotion(s, p, dt);
    if (arrived) {
      detonate(s, p);
      const last = list.pop()!;
      if (i < list.length) list[i] = last;
    }
  }
}

function detonate(s: GameState, p: Projectile): void {
  const r = p.stats.splash ?? 0;
  const kills = PROJECTILE_KINDS[p.kind].detonate(s, p);
  emit(s, { t: 'explode', x: p.tx, z: p.tz, r, kind: p.kind, kills });
}

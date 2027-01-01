// 'rail' projectile: the Shockline burning strip (PHASE3 §P3-B). Lives along the shot segment (p.ox,p.oz)→(p.tx,p.tz)
// for st.strip.duration (p.flightTime); every RAIL_STRIP_TICK it deals dps × tick to ground enemies within
// st.strip.width of the segment. Expiry "detonates" with no effect (0 kills; the explode event lets fx fizzle it out).
import { RAIL_STRIP_TICK } from '../../data/turrets/rail';
import { applyDamage } from '../../damage';
import { ENEMIES } from '../../data/enemies';
import { isTargetable } from '../../targeting';
import type { Enemy, GameState } from '../../types';
import type { ProjectileKindDef } from '../types';

/** Ground enemies on the segment (ax,az)→(bx,bz) within `width`, nearest to the start first (ties by id). */
export function enemiesOnLine(s: GameState, ax: number, az: number, bx: number, bz: number, width: number): Enemy[] {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const hits: { e: Enemy; k: number }[] = [];
  for (const e of s.enemies) {
    if (!isTargetable(e) || ENEMIES[e.type].flying) continue;
    const k = ((e.x - ax) * dx + (e.z - az) * dz) / len2;
    if (k < 0 || k > 1) continue;
    const px = ax + dx * k - e.x;
    const pz = az + dz * k - e.z;
    if (px * px + pz * pz <= width * width) hits.push({ e, k });
  }
  hits.sort((a, b) => a.k - b.k || a.e.id - b.e.id);
  return hits.map((h) => h.e);
}

export const RAIL_STRIP: ProjectileKindDef = {
  update(s, p, dt) {
    const strip = p.stats.strip;
    if (!strip) return true;
    const d = (p.data ??= { tick: 0 });
    d.tick = (d.tick ?? 0) + dt;
    while (d.tick >= RAIL_STRIP_TICK - 1e-9) {
      d.tick -= RAIL_STRIP_TICK;
      const dmg = strip.dps * RAIL_STRIP_TICK;
      for (const e of enemiesOnLine(s, p.ox, p.oz, p.tx, p.tz, strip.width)) {
        applyDamage(s, e, dmg, { src: 'rail', turretId: p.ownerId });
      }
    }
    return p.t >= p.flightTime - 1e-9;
  },
  detonate: () => 0,
};

// Rail Driver behaviour (PHASE3 §P3-B): hitscan line from the turret through the target out to `range`, piercing the
// nearest `st.pierce` ground enemies whose centre is within RAIL_LINE_WIDTH of the segment (absent = every one).
// Shockline (`st.strip`) leaves a 'rail' projectile along the line that burns for `strip.duration` (kinds/projectiles).
import { RAIL_LINE_WIDTH } from '../../data/turrets/rail';
import { applyDamage } from '../../damage';
import { spawnProjectile } from '../../projectiles';
import { enemiesOnLine } from '../projectiles/rail';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

function fireRail(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  const dx = target.x - t.x;
  const dz = target.z - t.z;
  const len = Math.hypot(dx, dz) || 1;
  const ex = t.x + (dx / len) * range;
  const ez = t.z + (dz / len) * range;
  let hits = enemiesOnLine(s, t.x, t.z, ex, ez, RAIL_LINE_WIDTH);
  if (st.pierce !== undefined && hits.length > st.pierce) hits = hits.slice(0, st.pierce);
  fireEvent(s, t, ex, ez, hits.map((e) => e.id));
  for (const e of hits) applyDamage(s, e, st.damage, { src: 'rail', turretId: t.id, armorPierce: st.armorPierce });
  if (st.strip) {
    const p = spawnProjectile(s, 'rail', t.id, t.x, t.z, ex, ez, -1, st.strip.duration, 0, st);
    p.x = (t.x + ex) / 2;
    p.z = (t.z + ez) / 2;
    p.data = { tick: 0 };
  }
}

export const RAIL_KIND: TurretKind = { fire: fireRail };

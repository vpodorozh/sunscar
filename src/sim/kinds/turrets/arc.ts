// Arc Coil behaviour (moved verbatim from sim/turrets.ts in P3-0).
import { ARC_JUMP_RANGE } from '../../data/turrets';
import { applyDamage } from '../../damage';
import { dist2 } from '../../math';
import { isTargetable } from '../../targeting';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

const chainHit: Enemy[] = [];

function fireArc(s: GameState, t: Turret, st: TurretLevelStats, first: Enemy): void {
  chainHit.length = 0;
  chainHit.push(first);
  const maxN = st.chains ?? 1;
  const jump2 = ARC_JUMP_RANGE * ARC_JUMP_RANGE;
  let prev = first;
  while (chainHit.length < maxN) {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of s.enemies) {
      if (!isTargetable(e) || chainHit.includes(e)) continue;
      const d2 = dist2(prev.x, prev.z, e.x, e.z);
      if (d2 > jump2) continue;
      if (d2 < bestD || (d2 === bestD && best && e.id < best.id)) { best = e; bestD = d2; }
    }
    if (!best) break;
    chainHit.push(best);
    prev = best;
  }
  fireEvent(s, t, first.x, first.z, chainHit.map((e) => e.id));
  const falloff = st.chainFalloff ?? 1;
  let mult = 1;
  for (const e of chainHit) {
    applyDamage(s, e, st.damage * mult, { src: 'arc', turretId: t.id, shieldMult: st.shieldMult, overload: !!st.overload });
    mult *= falloff;
  }
}

export const ARC_KIND: TurretKind = { fire: fireArc };

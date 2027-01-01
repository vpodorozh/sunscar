// Sun Lance behaviour: Annihilator line beam / Prism ramp (moved verbatim from sim/turrets.ts in P3-0).
import { LANCE_BEAM_WIDTH } from '../../data/turrets';
import { applyDamage } from '../../damage';
import { pointSegmentDistance } from '../../math';
import { isTargetable } from '../../targeting';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

function fireLanceBeam(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  const dx = target.x - t.x;
  const dz = target.z - t.z;
  const len = Math.hypot(dx, dz) || 1;
  const end = { x: t.x + (dx / len) * range, z: t.z + (dz / len) * range };
  const start = { x: t.x, z: t.z };
  const ids: number[] = [];
  const hits: Enemy[] = [];
  for (const e of s.enemies) {
    if (!isTargetable(e)) continue;
    if (pointSegmentDistance(e, start, end) <= LANCE_BEAM_WIDTH) { hits.push(e); ids.push(e.id); }
  }
  fireEvent(s, t, end.x, end.z, ids);
  for (const e of hits) applyDamage(s, e, st.damage, { src: 'lance', turretId: t.id, armorPierce: st.armorPierce });
}

function firePrism(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  if (t.rampTarget === e.id) t.rampHits++;
  else t.rampHits = 0;
  t.rampTarget = e.id;
  const ramp = st.ramp ? Math.min(st.ramp.max, st.ramp.perHit * t.rampHits) : 0;
  fireEvent(s, t, e.x, e.z, [e.id]);
  applyDamage(s, e, st.damage * (1 + ramp), { src: 'lance', turretId: t.id, armorPierce: st.armorPierce });
}

export const LANCE_KIND: TurretKind = {
  fire: (s, t, st, target, range) => (st.pierceLine ? fireLanceBeam(s, t, st, target, range) : firePrism(s, t, st, target)),
};

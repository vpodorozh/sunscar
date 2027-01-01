// Stasis Emitter behaviour: slow / resonance aura and Cryo Lock pulses (moved verbatim from applyAuras in P3-0).
import { ENEMIES } from '../../data/enemies';
import { applyStun } from '../../damage';
import { emit } from '../../events';
import { inRange, isTargetable } from '../../targeting';
import type { GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';

function stasisAura(s: GameState, t: Turret, st: TurretLevelStats, range: number, dt: number): void {
  for (const e of s.enemies) {
    if (!isTargetable(e) || !inRange(t, e, range)) continue;
    if ((st.slow ?? 0) > e.slow) e.slow = st.slow ?? 0;
    if (st.resonance) e.resonance = true;
  }
  if (st.cryoPulse) {
    t.pulseT += dt;
    if (t.pulseT >= st.cryoPulse.interval) {
      t.pulseT -= st.cryoPulse.interval;
      const ids: number[] = [];
      for (const e of s.enemies) {
        if (!isTargetable(e) || !inRange(t, e, range)) continue;
        applyStun(e, ENEMIES[e.type].boss ? st.cryoPulse.bossStun : st.cryoPulse.stun);
        ids.push(e.id);
      }
      emit(s, { t: 'fire', turretId: t.id, type: t.type, branch: t.branch, x: t.x, z: t.z, tx: t.x, tz: t.z, targetIds: ids });
    }
  }
}

/** Aura-only: no `fire`, so updateTurrets never targets with it. */
export const STASIS_KIND: TurretKind = { aura: stasisAura };

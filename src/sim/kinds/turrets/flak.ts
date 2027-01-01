// Flak Battery behaviour: shells / Seeker Pods salvo (moved verbatim from sim/turrets.ts in P3-0).
import { FLAK_SHELL_SPEED, MISSILE_SPEED } from '../../data/turrets';
import { spawnProjectile } from '../../projectiles';
import { findTargets } from '../../targeting';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

function fireFlak(s: GameState, t: Turret, st: TurretLevelStats, target: Enemy, range: number): void {
  if (st.salvo) {
    const targets = findTargets(s, t, st, range, st.salvo);
    if (targets.length === 0) targets.push(target);
    const ids: number[] = [];
    for (let i = 0; i < st.salvo; i++) {
      const e = targets[i % targets.length]!;
      ids.push(e.id);
      spawnProjectile(s, 'missile', t.id, t.x, t.z, e.x, e.z, e.id, 0, MISSILE_SPEED, st);
    }
    fireEvent(s, t, target.x, target.z, ids);
    return;
  }
  fireEvent(s, t, target.x, target.z, [target.id]);
  spawnProjectile(s, 'flak', t.id, t.x, t.z, target.x, target.z, target.id, 0, FLAK_SHELL_SPEED, st);
}

export const FLAK_KIND: TurretKind = { fire: fireFlak };

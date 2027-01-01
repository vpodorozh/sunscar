// Mortar behaviour (moved verbatim from sim/turrets.ts in P3-0).
import { MORTAR_FLIGHT_TIME } from '../../data/turrets';
import { predictPosition } from '../../predict';
import { spawnProjectile } from '../../projectiles';
import { rand } from '../../rng';
import type { Enemy, GameState, Turret, TurretLevelStats } from '../../types';
import type { TurretKind } from '../types';
import { fireEvent } from './fireEvent';

function fireMortar(s: GameState, t: Turret, st: TurretLevelStats, e: Enemy): void {
  const aim = predictPosition(s, e, MORTAR_FLIGHT_TIME);
  fireEvent(s, t, aim.x, aim.z, [e.id]);
  if (st.bomblets) {
    for (let i = 0; i < st.bomblets.count; i++) {
      const ang = rand(s) * Math.PI * 2;
      const rad = Math.sqrt(rand(s)) * st.bomblets.scatter;
      spawnProjectile(s, 'bomblet', t.id, t.x, t.z, aim.x + Math.cos(ang) * rad, aim.z + Math.sin(ang) * rad, -1, MORTAR_FLIGHT_TIME, 0, st);
    }
  } else {
    spawnProjectile(s, 'mortar', t.id, t.x, t.z, aim.x, aim.z, e.id, MORTAR_FLIGHT_TIME, 0, st);
  }
}

export const MORTAR_KIND: TurretKind = { fire: fireMortar };

// Step 3: boss behaviours, dispatched through the boss table (sim/bosses, PHASE3 §P3-0).
import { ENEMIES } from './data/enemies';
import { BOSSES } from './bosses';
import type { Enemy, GameState } from './types';

export function updateBosses(s: GameState, dt: number): void {
  for (const e of s.enemies) {
    if (!ENEMIES[e.type].boss || e.hp <= 0) continue;
    BOSSES[e.type]?.update(s, e, dt);
  }
}

/** Force a burrowed boss to surface (Mine Layer Tremor Charge). False when it cannot (not burrowed / no hook). */
export function forceSurface(s: GameState, e: Enemy): boolean {
  return BOSSES[e.type]?.forceSurface?.(s, e) ?? false;
}

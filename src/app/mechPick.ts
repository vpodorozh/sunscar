// MAPS2 §4.6: world pick point of a map's mapAction target (the Nightbloom sluice doors at the fork). Mouse, touch and
// the pad A button toggle the gate when they land within `r` of it and not on a pad. Null on maps without one.
import { mapOf } from '../sim/map';
import { pointAt } from '../sim/path';
import type { GameState } from '../sim/types';

/** Pick radius around the fork (world units). */
export const GATE_PICK_RADIUS = 5;

export function mapActionPick(s: GameState): { x: number; z: number; r: number } | null {
  const m = mapOf(s);
  const def = m.mechanic;
  if (def?.kind !== 'gates') return null;
  const path = m.paths[def.branches[0]];
  if (!path) return null;
  const q = pointAt(path, def.fork);
  return { x: q.x, z: q.z, r: GATE_PICK_RADIUS };
}

/** True when the ground point is on the map-action target. */
export function onMapAction(s: GameState, g: { x: number; z: number } | null): boolean {
  if (!g) return false;
  const p = mapActionPick(s);
  return p !== null && Math.hypot(g.x - p.x, g.z - p.z) <= p.r;
}

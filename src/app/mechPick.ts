// MAPS2 §4.6 / CAMPAIGN §3.1: world pick points of a map's mapAction targets. Nightbloom: the sluice doors at the fork
// (id 0). Mirror Flats: each beam zone's ground marker (id = zone; only a zone the beam can move to right now, so a
// click on the lit zone or while the mirrors turn still fires the cannon) and the mirror tower (id 15 = next zone).
// Mouse, touch and the pad A button send the id when they land on a target and not on a pad. Null on other maps.
import { mapOf } from '../sim/map';
import { pointAt } from '../sim/path';
import type { GameState } from '../sim/types';

/** Pick radius around the fork (world units). */
export const GATE_PICK_RADIUS = 5;
/** Pick radius around a beam zone's centre and around the mirror tower (CAMPAIGN §3.1). */
export const BEAM_PICK_RADIUS = 5;
/** Mirror tower position (render-only data of the map, duplicated here to keep app → render imports out). */
const MIRROR_TOWER = { x: -6, z: 1 };
const BEAM_NEXT = 15;

export function mapActionPick(s: GameState): { x: number; z: number; r: number } | null {
  const m = mapOf(s);
  const def = m.mechanic;
  if (def?.kind === 'beam') return { x: MIRROR_TOWER.x, z: MIRROR_TOWER.z, r: BEAM_PICK_RADIUS };
  if (def?.kind !== 'gates') return null;
  const path = m.paths[def.branches[0]];
  if (!path) return null;
  const q = pointAt(path, def.fork);
  return { x: q.x, z: q.z, r: GATE_PICK_RADIUS };
}

/** mapAction id for a ground point, or null when it is not on a target. */
export function mapActionAt(s: GameState, g: { x: number; z: number } | null): number | null {
  if (!g) return null;
  const m = mapOf(s);
  const def = m.mechanic;
  if (def?.kind === 'beam') {
    const st = s.mech;
    if (st?.kind !== 'beam' || st.t > 0) return null;
    let best = -1;
    let bestD = BEAM_PICK_RADIUS;
    const n = Math.min(4, def.zones.length);
    for (let i = 0; i < n; i++) {
      if (i === st.zone) continue;
      const z = def.zones[i]!;
      const path = m.paths[z.lane];
      if (!path) continue;
      const q = pointAt(path, (z.from + z.to) / 2);
      const d = Math.hypot(g.x - q.x, g.z - q.z);
      if (d <= bestD) { bestD = d; best = i; }
    }
    if (best >= 0) return best;
    return Math.hypot(g.x - MIRROR_TOWER.x, g.z - MIRROR_TOWER.z) <= BEAM_PICK_RADIUS ? BEAM_NEXT : null;
  }
  const p = mapActionPick(s);
  return p !== null && Math.hypot(g.x - p.x, g.z - p.z) <= p.r ? 0 : null;
}

/** True when the ground point is on the map-action target. */
export function onMapAction(s: GameState, g: { x: number; z: number } | null): boolean {
  return mapActionAt(s, g) !== null;
}

/** The id the map-action key / pad chord / HUD button sends: 15 (next zone) on Mirror Flats, else 0. */
export function mapActionKeyId(s: GameState): number {
  return mapOf(s).mechanic?.kind === 'beam' ? BEAM_NEXT : 0;
}

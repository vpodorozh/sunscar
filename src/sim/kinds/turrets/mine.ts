// Mine Layer behaviour (PHASE3 §P3-B). `fire` is a deliberate no-op: it only lets the shared loop track targets, so
// `t.idleT` means "seconds without a ground target in range". `onIdle` seeds once t.idleT ≥ st.mines.idleDelay: one
// 'mine' projectile per st.mines.seedInterval (t.data.seedT), at most st.mines.cap live per turret, lobbed onto a
// lane point in range (MINE_SEED_TRIES random candidates, the one farthest from existing mines wins). rand(s) only.
import {
  MINE_ARM_TIME, MINE_LANE_STEP, MINE_LATERAL, MINE_SEED_TRIES,
} from '../../data/turrets/mine';
import { emit } from '../../events';
import { mapOf } from '../../map';
import { pointAt, normalAt } from '../../path';
import { spawnProjectile } from '../../projectiles';
import { rand } from '../../rng';
import type { GameState, Turret, TurretLevelStats, Vec2 } from '../../types';
import type { TurretKind } from '../types';

interface Spot { lane: number; d: number }

/** Lane arc positions (ground lanes, MINE_LANE_STEP apart) whose point is within `range` of (x, z). Deterministic. */
export function mineSpots(s: GameState, x: number, z: number, range: number): Spot[] {
  const m = mapOf(s);
  const out: Spot[] = [];
  const r2 = range * range;
  const q: Vec2 = { x: 0, z: 0 };
  m.groundLanes.forEach((id, lane) => {
    const p = m.paths[id];
    if (!p) return;
    for (let d = 0; d <= p.length; d += MINE_LANE_STEP) {
      pointAt(p, d, q);
      if ((q.x - x) ** 2 + (q.z - z) ** 2 <= r2) out.push({ lane, d });
    }
  });
  return out;
}

/** Live mines (armed or in flight) owned by turret `id`. */
export function minesOf(s: GameState, id: number): number {
  let n = 0;
  for (const p of s.projectiles) if (p.kind === 'mine' && p.ownerId === id) n++;
  return n;
}

function seedMine(s: GameState, t: Turret, st: TurretLevelStats, range: number): boolean {
  const spots = mineSpots(s, t.x, t.z, range);
  if (spots.length === 0) return false;
  const m = mapOf(s);
  const lat = m.laneWidth * MINE_LATERAL;
  const q: Vec2 = { x: 0, z: 0 };
  const nrm: Vec2 = { x: 0, z: 0 };
  let bx = 0;
  let bz = 0;
  let best = -1;
  for (let i = 0; i < MINE_SEED_TRIES; i++) {
    const sp = spots[Math.min(spots.length - 1, Math.floor(rand(s) * spots.length))]!;
    const off = (rand(s) * 2 - 1) * lat;
    const path = m.paths[m.groundLanes[sp.lane]!]!;
    pointAt(path, sp.d, q);
    normalAt(path, sp.d, nrm);
    const x = q.x + nrm.x * off;
    const z = q.z + nrm.z * off;
    let near = Infinity;
    for (const p of s.projectiles) {
      if (p.kind !== 'mine') continue;
      const d2 = (p.tx - x) ** 2 + (p.tz - z) ** 2;
      if (d2 < near) near = d2;
    }
    if (near > best) { best = near; bx = x; bz = z; }
  }
  const p = spawnProjectile(s, 'mine', t.id, t.x, t.z, bx, bz, -1, MINE_ARM_TIME, 0, st);
  p.data = { fuse: 0, chain: 0 };
  emit(s, { t: 'mineSeed', turretId: t.id, id: p.id, x: bx, z: bz });
  return true;
}

export const MINE_KIND: TurretKind = {
  fire() { /* mines do the damage; see header */ },
  onIdle(s, t, st, range, dt) {
    const mc = st.mines;
    if (!mc) return;
    const d = (t.data ??= { seedT: 0 });
    if (t.idleT < mc.idleDelay) { d.seedT = 0; return; }
    d.seedT = (d.seedT ?? 0) + dt;
    if (d.seedT < mc.seedInterval) return;
    d.seedT = 0;
    if (minesOf(s, t.id) >= mc.cap) return;
    seedMine(s, t, st, range);
  },
};

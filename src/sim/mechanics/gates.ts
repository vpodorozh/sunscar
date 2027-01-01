// NIGHTBLOOM sand gate (MAPS2 §4.2). The player (mapAction 0) picks which branch the column takes past the fork. The
// open branch drains over `drainTime` while enemies walk it; a shut branch (left in peace, even while the tail of the
// column still walks out of it) or an empty one charges over `chargeTime`. Turrets on a pad of
// a charged branch deal up to +maxBonus damage (MechCore.padDmg).
import { ENEMIES } from '../data/enemies';
import { emit } from '../events';
import { mapOf } from '../map';
import { pointAt } from '../path';
import type { GameState, MechanicDef, MechState, Vec2 } from '../types';
import { changed, type MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'gates' }>;
type St = Extract<MechState, { kind: 'gates' }>;

/** Precision of the published padDmg (the stored charge is exact). */
const PAD_EPS = 1 / 256;

/** Lane distance where each branch rejoins the other lane (first shared vertex after the fork). Derived, cached. */
const rejoinCache = new WeakMap<Def, [number, number]>();

export function rejoinOf(s: GameState, def: Def): [number, number] {
  let r = rejoinCache.get(def);
  if (!r) {
    const map = mapOf(s);
    const at = (b: 0 | 1): number => {
      const own = map.lanes[def.branches[b]]!;
      const other = map.lanes[def.branches[1 - b]!]!;
      const path = map.paths[def.branches[b]]!;
      for (let i = 0; i < own.length; i++) {
        if (path.cum[i]! <= def.fork) continue;
        const v: Vec2 = own[i]!;
        if (other.some((q) => q.x === v.x && q.z === v.z)) return path.cum[i]!;
      }
      return path.length;
    };
    r = [at(0), at(1)];
    rejoinCache.set(def, r);
  }
  return r;
}

/** True while a live ground enemy walks branch `b` between the fork and its rejoin point. */
export function branchOccupied(s: GameState, def: Def, b: 0 | 1): boolean {
  const lane = def.branches[b];
  const rj = rejoinOf(s, def)[b];
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.lane !== lane || ENEMIES[e.type].flying) continue;
    if (e.dist > def.fork && e.dist < rj) return true;
  }
  return false;
}

function rebuild(st: St, def: Def): void {
  const next = def.padBranch.map((b) => (b < 0 ? 1 : 1 + def.maxBonus * st.charge[b as 0 | 1]));
  if (changed(st.padDmg, next, PAD_EPS)) st.padDmg = next;
}

export const GATES: MechanicKind<Def> = {
  create(_s, def) {
    // the gate starts open to the second (short) branch: a player who never touches it hands the column the fast road
    const st: St = { kind: 'gates', open: 1, cd: 0, charge: [0, 0], toggles: 0, fork: { d: def.fork, to: def.branches[1] } };
    rebuild(st, def);
    return st;
  },

  update(s, def, dt) {
    const st = s.mech as St;
    st.cd = Math.max(0, st.cd - dt);
    for (const b of [0, 1] as const) {
      const before = st.charge[b];
      // the open branch drains while the column walks it; a shut branch (left in peace) or an empty one charges
      const c = b === st.open && branchOccupied(s, def, b) ? before - dt / def.drainTime : before + dt / def.chargeTime;
      const next = c < 0 ? 0 : c > 1 ? 1 : c;
      if (next !== before) st.charge = b === 0 ? [next, st.charge[1]] : [st.charge[0], next];
      if (next >= 1 && before < 1) {
        const lane = mapOf(s).paths[def.branches[b]]!;
        const q = pointAt(lane, (def.fork + rejoinOf(s, def)[b]) / 2);
        emit(s, { t: 'mech', k: 'bloom', a: b, b: 0, x: q.x, z: q.z });
      }
    }
    rebuild(st, def);
  },

  action(s, def, id) {
    if (id !== 0) return { ok: false, reason: 'invalid' };
    const st = s.mech as St;
    if (st.cd > 0) return { ok: false, reason: 'cooldown' };
    st.open = st.open === 0 ? 1 : 0;
    st.cd = def.cooldown;
    st.fork = { d: def.fork, to: def.branches[st.open] };
    st.toggles++;
    const q = pointAt(mapOf(s).paths[def.branches[0]]!, def.fork);
    emit(s, { t: 'mech', k: 'gate', a: st.open, b: 0, x: q.x, z: q.z });
    return { ok: true };
  },
};

// Sand Colossus behaviour (PHASE3 §P3-E). Never burrows (no forceSurface); stun is capped by applyStun like every boss.
//  - onHit: while any armour plate stands, the current plate (order p0 → p1 → p2) takes the hit after armour, and only
//    COLOSSUS_CYCLE.coreLeak of it reaches the core. A plate at 0 emits { t: 'plateBreak' } and staggers the walker;
//    overflow is lost (a break is a beat, not a pass-through). With all plates gone every hit lands in full.
//  - update: every podInterval seconds launch podsPerVolley scuttler pods ({ t: 'podLaunch' } per pod, landing point
//    mid-lane); podFlight seconds later each pod spawns podScuttlers scuttlers at its landing distance (spawnEnemy
//    counts them in the colossus' wave). A colossus that dies with pods in the air takes them with it.
import { BOSS_STUN_CAP } from '../constants';
import { COLOSSUS, COLOSSUS_CYCLE as C } from '../data/enemies/colossus';
import { spawnEnemy } from '../enemies';
import { emit } from '../events';
import { laneOf, mapOf } from '../map';
import { pointAt } from '../path';
import { randRange } from '../rng';
import type { Enemy, GameState, Vec2 } from '../types';
import type { BossBehavior } from '../kinds/types';

const tmp: Vec2 = { x: 0, z: 0 };

/** Index of the plate currently in front (lowest unbroken), -1 when the core is exposed. */
export function currentPlate(e: Enemy): number {
  const d = e.data;
  if (!d) return -1;
  for (let i = 0; i < C.plates; i++) if ((d[`p${i}`] ?? 0) > 0) return i;
  return -1;
}

/** Plates still standing. */
export function platesLeft(e: Enemy): number {
  let n = 0;
  for (let i = 0; i < C.plates; i++) if ((e.data?.[`p${i}`] ?? 0) > 0) n++;
  return n;
}

function launch(s: GameState, e: Enemy, d: Record<string, number>): void {
  const lanes = mapOf(s).groundLanes;
  const own = Math.max(0, lanes.indexOf(e.lane));
  for (let i = 0; i < C.podsPerVolley; i++) {
    const li = (own + i) % lanes.length;
    const lane = lanes[li]!;
    const len = laneOf(s, lane).length;
    const r = randRange(s, C.podNear, C.podFar);
    let dist = lane === e.lane ? e.dist + (len - e.dist) * r : len * r;
    if (lane === e.lane && i > 0) dist = e.dist + (len - e.dist) * Math.min(0.9, r + 0.2); // second pod on the same lane lands further on
    dist = Math.min(len - 1, Math.max(0, dist));
    d[`d${i}`] = dist;
    d[`l${i}`] = li;
    pointAt(laneOf(s, lane), dist, tmp);
    emit(s, { t: 'podLaunch', id: e.id, x: e.x, z: e.z, tx: tmp.x, tz: tmp.z });
  }
  d.fl = C.podFlight;
}

function land(s: GameState, e: Enemy, d: Record<string, number>): void {
  const lanes = mapOf(s).groundLanes;
  for (let i = 0; i < C.podsPerVolley; i++) {
    const lane = lanes[d[`l${i}`] ?? 0] ?? e.lane;
    const len = laneOf(s, lane).length;
    const base = d[`d${i}`] ?? 0;
    for (let k = 0; k < C.podScuttlers; k++) {
      const dist = base + (k - (C.podScuttlers - 1) / 2) * C.podSpread;
      spawnEnemy(s, 'scuttler', lane, e.wave, 1, Math.min(len - 0.01, Math.max(0, dist)));
    }
  }
}

export const COLOSSUS_BOSS: BossBehavior = {
  update(s, e, dt) {
    e.cycleT += dt;
    const d = e.data;
    if (!d) return;
    if (d.fl! > 0) {
      d.fl = Math.max(0, d.fl! - dt);
      if (d.fl === 0) land(s, e, d);
    }
    d.pod = d.pod! - dt;
    if (d.pod <= 0) {
      d.pod += C.podInterval;
      if (d.fl === 0) launch(s, e, d);
    }
  },

  onHit(s, e, dmg, hit) {
    const d = e.data;
    const i = currentPlate(e);
    if (!d || i < 0) return dmg;
    // the plate takes the hit after armour (armour pierce counts); the core gets coreLeak of it, pre-compensated for the
    // armour applyDamage subtracts next so the core loses exactly that share
    const armor = COLOSSUS.armor * (1 - (hit.armorPierce ?? 0));
    const plateDmg = Math.max(1, dmg - armor);
    const key = `p${i}`;
    const left = d[key]! - plateDmg;
    s.stats.damageDealt += Math.min(plateDmg, d[key]!);
    if (left <= 0) {
      d[key] = 0;
      if (e.stunT < C.breakStagger) e.stunT = Math.min(C.breakStagger, BOSS_STUN_CAP);
      emit(s, { t: 'plateBreak', id: e.id, plate: i, x: e.x, z: e.z });
    } else d[key] = left;
    return plateDmg * C.coreLeak + armor;
  },
};

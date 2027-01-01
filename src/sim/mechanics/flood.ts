// DROWNED WADI flash flood (MAPS2 §3.2). Phases 0 dry → 1 warn → 2 surge → 3 hold → 4 drain → 0, all in sim seconds.
// From the warning until the bed is dry the fork routes the bed lane onto the bank road; the surge front runs up the
// bed from `bedTo` to the fork, sweeping what it passes back to the bank (damage, shield strip, stun) and putting the
// low pads under water (their turrets are stunned until the bed is dry).
import { ENEMIES } from '../data/enemies';
import { forceSurface } from '../boss';
import { updateEnemyPosition } from '../enemies';
import { emit } from '../events';
import { laneOf, mapOf } from '../map';
import { pointAt } from '../path';
import type { Enemy, GameState, MechanicDef, MechState } from '../types';
import { addSlow, type MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'flood' }>;
type St = Extract<MechState, { kind: 'flood' }>;

/** Lane distance of each low pad's nearest bed point (derived, immutable; keyed by the def object). */
const projCache = new WeakMap<Def, number[]>();

export function lowPadProjections(s: GameState, def: Def): number[] {
  let p = projCache.get(def);
  if (!p) {
    const map = mapOf(s);
    const lane = map.paths[def.lane]!;
    const q = { x: 0, z: 0 };
    p = def.lowPads.map((id) => {
      const pad = map.pads[id]!;
      let best = 0;
      let bestD = Infinity;
      for (let d = 0; d <= lane.length; d += 0.25) {
        pointAt(lane, d, q);
        const d2 = (q.x - pad.x) ** 2 + (q.z - pad.z) ** 2;
        if (d2 < bestD) { bestD = d2; best = d; }
      }
      return best;
    });
    projCache.set(def, p);
  }
  return p;
}

/** True for a flood wave: listed, or an endless wave on the endless cadence. */
export function isFloodWave(s: GameState, def: Def, w: number): boolean {
  return def.waves.includes(w) || (w > s.mods.finalWave && w % def.endlessEvery === 0);
}

/** Seconds until the bed is dry again (phases 2–4), used as the stun of turrets on submerged pads. */
function remaining(st: St, def: Def): number {
  const speed = (def.bedTo - def.fork) / def.surge;
  if (st.phase === 2) return Math.max(0, st.front - def.fork) / speed + def.hold + def.drain;
  if (st.phase === 3) return st.t + def.drain;
  if (st.phase === 4) return st.t;
  return 0;
}

function sweep(s: GameState, def: Def, st: St, e: Enemy): void {
  const ed = ENEMIES[e.type];
  if (ed.boss) {
    if (e.burrowed) forceSurface(s, e); // surfaces in the water; not moved (it wades: auras)
    return;
  }
  const x0 = e.x;
  const z0 = e.z;
  if (e.burrowed) {
    e.burrowed = false;
    emit(s, { t: 'surface', id: e.id, type: e.type, x: e.x, z: e.z });
  }
  e.shield = 0;
  const dmg = def.sweepFrac * e.maxHp;
  const dealt = Math.min(e.hp, dmg);
  e.hp -= dmg;
  s.stats.damageDealt += dealt;
  e.sinceHit = 0;
  e.lastHitBy = -1;
  st.swept++;
  if (e.hp <= 0) {
    e.hp = 0;
    e.killSrc = 'flood';
    e.overkill = false;
    e.overloadMark = false;
    st.floodKills++;
    return;
  }
  emit(s, { t: 'mech', k: 'swept', a: e.id, b: 0, x: x0, z: z0 });
  const frac = (e.dist - def.fork) / (def.bedTo - def.fork);
  e.lane = def.to;
  e.dist = Math.max(0, def.fork - 0.5 - def.sweepSpread * frac);
  e.stunT = Math.max(e.stunT, def.sweepStun);
  updateEnemyPosition(s, e);
}

/** Sweep every eligible ground enemy on the bed lane with lo < dist ≤ hi (order of s.enemies). */
function sweepRange(s: GameState, def: Def, st: St, lo: number, hi: number): void {
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.lane !== def.lane || ENEMIES[e.type].flying) continue;
    if (e.dist > lo && e.dist <= hi) sweep(s, def, st, e);
  }
}

function stunLowPads(s: GameState, def: Def, st: St): void {
  const rem = remaining(st, def);
  for (let i = 0; i < def.lowPads.length; i++) {
    if (st.under[i] !== 1) continue;
    const tid = s.pads[def.lowPads[i]!]!.turretId;
    if (tid === null) continue;
    const t = s.turrets.find((x) => x.id === tid);
    if (!t) continue;
    if (t.stunT <= 0) emit(s, { t: 'turretStun', turretId: t.id, duration: rem });
    t.stunT = Math.max(t.stunT, rem);
  }
}

function emitAt(s: GameState, def: Def, k: 'floodWarn' | 'floodSurge' | 'floodHold' | 'floodDrain' | 'floodDry', d: number, a = 0): void {
  const q = pointAt(laneOf(s, def.lane), d);
  emit(s, { t: 'mech', k, a, b: 0, x: q.x, z: q.z });
}

export const FLOOD: MechanicKind<Def> = {
  create(s, def) {
    return {
      kind: 'flood', phase: 0, t: 0, next: -1, front: def.bedTo, wave: s.wave, swept: 0, floodKills: 0, floods: 0,
      under: new Array<number>(def.lowPads.length).fill(0), fork: { d: def.fork, to: null },
    };
  },

  update(s, def, dt) {
    const st = s.mech as St;
    // 1 schedule: a flood wave starting while dry arms the timer (a flood wave during a flood is skipped)
    if (s.wave > st.wave) {
      st.wave = s.wave;
      if (isFloodWave(s, def, s.wave) && st.phase === 0 && st.next < 0) {
        let boss = false;
        for (const sp of s.spawners) if (sp.wave === s.wave && ENEMIES[sp.group.type].boss) boss = true;
        st.next = boss ? def.bossDelay : def.delay;
      }
    }
    switch (st.phase) {
      case 0:
        if (st.next >= 0) {
          st.next -= dt;
          if (st.next <= 0) {
            st.next = -1;
            st.phase = 1;
            st.t = def.warn;
            st.fork = { d: def.fork, to: def.to };
            st.floods++;
            emitAt(s, def, 'floodWarn', def.bedTo, def.warn);
          }
        }
        break;
      case 1:
        st.t -= dt;
        if (st.t <= 0) {
          st.phase = 2;
          st.t = 0;
          st.front = def.bedTo;
          emitAt(s, def, 'floodSurge', def.bedTo);
        }
        break;
      case 2: {
        st.front -= ((def.bedTo - def.fork) / def.surge) * dt;
        sweepRange(s, def, st, Math.max(st.front, def.fork), def.bedTo);
        const proj = lowPadProjections(s, def);
        for (let i = 0; i < proj.length; i++) {
          if (st.under[i] === 0 && st.front <= proj[i]!) {
            st.under[i] = 1;
            const pad = s.pads[def.lowPads[i]!]!;
            emit(s, { t: 'mech', k: 'submerge', a: pad.id, b: 0, x: pad.x, z: pad.z });
          }
        }
        if (st.front <= def.fork) {
          st.front = def.fork;
          st.phase = 3;
          st.t = def.hold;
          emitAt(s, def, 'floodHold', def.fork);
        }
        stunLowPads(s, def, st);
        break;
      }
      case 3:
        st.t -= dt;
        sweepRange(s, def, st, def.fork, def.bedTo);
        if (st.t <= 0) {
          st.phase = 4;
          st.t = def.drain;
          emitAt(s, def, 'floodDrain', (def.fork + def.bedTo) / 2);
        }
        stunLowPads(s, def, st);
        break;
      case 4:
        st.t -= dt;
        sweepRange(s, def, st, def.fork, def.bedTo);
        if (st.t <= 0) {
          st.phase = 0;
          st.t = 0;
          st.front = def.bedTo;
          st.fork = { d: def.fork, to: null };
          st.under = new Array<number>(def.lowPads.length).fill(0);
          emitAt(s, def, 'floodDry', (def.fork + def.bedTo) / 2);
        } else stunLowPads(s, def, st);
        break;
    }
  },

  auras(s, def) {
    const st = s.mech as St;
    if (st.phase < 2) return;
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.lane !== def.lane || ENEMIES[e.type].flying) continue;
      if (e.dist > def.fork && e.dist <= def.bedTo) addSlow(e, def.wade);
    }
  },
};

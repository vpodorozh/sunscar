// EMERALD TERRACES pressure vents (docs/tech/CAMPAIGN.md §3.2). Hot springs sit in the lanes. Every kill within
// `feed` of a vent that is not cooling down adds one pressure (a boss fills it) and resets its idle clock; an idle vent
// loses one pressure per `decay` seconds, so pressure cannot be banked between waves. At `need` the vent erupts: every
// ground enemy within `radius` loses `frac` of its max HP (shield stripped first), is stunned and thrown `back` along
// its lane (a burrowed one surfaces); a boss loses `bossFrac`, is stunned `bossStun` and a burrowed Leviathan is forced
// up, but it is not moved. Flyers are untouched. No player command, no randomness; effects follow s.enemies order.
import { ENEMIES } from '../data/enemies';
import { forceSurface } from '../boss';
import { updateEnemyPosition } from '../enemies';
import { emit } from '../events';
import type { Enemy, GameState, MechanicDef, MechState } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'vents' }>;
type St = Extract<MechState, { kind: 'vents' }>;

/** Index of each vent within `r` of (x, z), in vent order. */
function ventsNear(def: Def, x: number, z: number, r: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < def.vents.length; i++) {
    const v = def.vents[i]!;
    if ((v.x - x) ** 2 + (v.z - z) ** 2 <= r * r) out.push(i);
  }
  return out;
}

function hit(s: GameState, def: Def, e: Enemy): void {
  const boss = ENEMIES[e.type].boss === true;
  const x0 = e.x;
  const z0 = e.z;
  if (boss) {
    if (e.burrowed) forceSurface(s, e);
  } else if (e.burrowed) {
    e.burrowed = false;
    emit(s, { t: 'surface', id: e.id, type: e.type, x: e.x, z: e.z });
  }
  e.shield = 0;
  const dmg = (boss ? def.bossFrac : def.frac) * e.maxHp;
  const dealt = Math.min(e.hp, dmg);
  e.hp -= dmg;
  s.stats.damageDealt += dealt;
  e.sinceHit = 0;
  if (e.hp <= 0) {
    e.hp = 0;
    e.killSrc = 'vent';
    e.lastHitBy = -1;
    e.overkill = false;
    e.overloadMark = false;
    return;
  }
  e.stunT = Math.max(e.stunT, boss ? def.bossStun : def.stun);
  if (boss) return;
  e.dist = Math.max(0, e.dist - def.back);
  updateEnemyPosition(s, e);
  // the view's pop-up arc (EnemyViews.onSwept with a high lift): b = 1 marks a vent throw, not a flood sweep
  emit(s, { t: 'mech', k: 'swept', a: e.id, b: 1, x: x0, z: z0 });
}

function erupt(s: GameState, def: Def, st: St, i: number): void {
  const v = def.vents[i]!;
  let n = 0;
  for (const e of s.enemies) {
    if (e.hp <= 0 || ENEMIES[e.type].flying) continue;
    if ((e.x - v.x) ** 2 + (e.z - v.z) ** 2 > def.radius * def.radius) continue;
    hit(s, def, e);
    n++;
  }
  st.p[i] = 0;
  st.cd[i] = def.cd;
  st.idle[i] = 0;
  st.eruptions++;
  st.hit += n;
  emit(s, { t: 'mech', k: 'erupt', a: i, b: n, x: v.x, z: v.z });
}

export const VENTS: MechanicKind<Def> = {
  create(_s, def): St {
    const n = def.vents.length;
    return { kind: 'vents', p: new Array<number>(n).fill(0), cd: new Array<number>(n).fill(0), idle: new Array<number>(n).fill(0), eruptions: 0, hit: 0 };
  },

  update(s, def, dt) {
    const st = s.mech as St;
    for (let i = 0; i < def.vents.length; i++) {
      if (st.cd[i]! > 0) st.cd[i] = Math.max(0, st.cd[i]! - dt);
      if (st.p[i]! > 0) {
        let idle = st.idle[i]! + dt;
        while (idle >= def.decay && st.p[i]! > 0) {
          idle -= def.decay;
          st.p[i] = st.p[i]! - 1;
        }
        st.idle[i] = st.p[i]! > 0 ? idle : 0;
      }
      if (st.p[i]! >= def.need) erupt(s, def, st, i);
    }
  },

  death(s, def, e) {
    if (ENEMIES[e.type].flying) return;
    const st = s.mech as St;
    const gain = ENEMIES[e.type].boss ? def.need : 1;
    for (const i of ventsNear(def, e.x, e.z, def.feed)) {
      if (st.cd[i]! > 0) continue; // a cooling vent (the one that just erupted among them) takes no food
      st.p[i] = Math.min(def.need, st.p[i]! + gain);
      st.idle[i] = 0;
    }
  },
};

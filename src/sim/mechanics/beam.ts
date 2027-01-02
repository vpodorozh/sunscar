// MIRROR FLATS sun beam (docs/tech/CAMPAIGN.md §3.1). A field of mirrors around the brine pool feeds one tower that
// throws a burning beam onto one of four lane zones. The player (mapAction 0–3 = that zone, 15 = the next one) swings
// it; the mirrors then turn for `travel` seconds with the beam off. While lit, every ground enemy walking the zone
// burns (shield first at `shieldMult`, armour ignored, bosses at `bossFrac` of the HP part) and the pads around the lit
// zone are dazzled: their turrets deal `glare` damage (MechCore.padDmg). Flyers and burrowed enemies are never burned.
// No randomness.
import { ENEMIES } from '../data/enemies';
import { emit } from '../events';
import { mapOf } from '../map';
import { pointAt } from '../path';
import type { Enemy, GameState, MechanicDef, MechState, Result } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'beam' }>;
type St = Extract<MechState, { kind: 'beam' }>;

/** mapAction id that swings the beam to the next zone (keyboard G, pad LT + A, the HUD button). */
export const BEAM_NEXT = 15;

/** Zone count (the state's zone field is 0–3). */
export const zoneCount = (def: Def): number => Math.min(4, def.zones.length);

/** True while the beam shines (the mirrors are not turning). */
export const beamLit = (st: { t: number }): boolean => st.t <= 0;

/** World point at the middle of zone `i` (fx, picks, the bot). */
export function zoneCenter(s: GameState, def: Def, i: number): { x: number; z: number } {
  const z = def.zones[i]!;
  return pointAt(mapOf(s).paths[z.lane]!, (z.from + z.to) / 2);
}

/** True when `e` stands inside zone `i` and can burn (ground, surfaced, alive). */
export function inZone(def: Def, i: number, e: Enemy): boolean {
  const z = def.zones[i]!;
  return e.hp > 0 && e.lane === z.lane && e.dist >= z.from && e.dist <= z.to && !e.burrowed && !ENEMIES[e.type].flying;
}

/** padDmg for the current state: `glare` on the lit zone's pads, 1 elsewhere; a new array only on a change. */
function rebuild(s: GameState, def: Def, st: St): void {
  const n = s.pads.length;
  const lit = beamLit(st);
  const dazzled = lit ? def.zonePads[st.zone] ?? [] : [];
  const prev = st.padDmg;
  let same = !!prev && prev.length === n;
  if (same) for (let i = 0; i < n && same; i++) same = prev![i] === (dazzled.includes(i) ? def.glare : 1);
  if (same) return;
  const next = new Array<number>(n).fill(1);
  for (const p of dazzled) if (p >= 0 && p < n) next[p] = def.glare;
  st.padDmg = next;
}

function burn(s: GameState, def: Def, st: St, e: Enemy, dt: number): void {
  const boss = ENEMIES[e.type].boss === true;
  let d = (def.burn + def.burnFrac * e.maxHp * (boss ? def.bossFrac : 1)) * dt;
  let dealt = 0;
  if (e.shield > 0) {
    const sd = d * def.shieldMult;
    if (sd < e.shield) {
      e.shield -= sd;
      dealt = sd;
      d = 0;
    } else {
      dealt = e.shield;
      d = (sd - e.shield) / def.shieldMult;
      e.shield = 0;
    }
  }
  if (d > 0) {
    dealt += Math.min(e.hp, d);
    e.hp -= d;
  }
  e.sinceHit = 0;
  s.stats.damageDealt += dealt;
  st.burned += dealt;
  if (e.hp <= 0) {
    e.hp = 0;
    e.killSrc = 'beam';
    e.lastHitBy = -1;
    e.overkill = false;
    e.overloadMark = false;
  }
}

export const BEAM: MechanicKind<Def> = {
  create(s, def): St {
    const st: St = { kind: 'beam', zone: 0, t: 0, moves: 0, burned: 0 };
    rebuild(s, def, st);
    return st;
  },

  update(s, def, dt) {
    const st = s.mech as St;
    if (st.t > 0) {
      st.t = st.t - dt <= 1e-9 ? 0 : st.t - dt; // snap: no float residue left on the clock
      if (st.t <= 0) {
        const c = zoneCenter(s, def, st.zone);
        emit(s, { t: 'mech', k: 'beamOn', a: st.zone, b: 0, x: c.x, z: c.z });
      }
    }
    rebuild(s, def, st);
    if (!beamLit(st) || s.phase !== 'playing') return;
    for (const e of s.enemies) if (inZone(def, st.zone, e)) burn(s, def, st, e, dt);
  },

  action(s, def, id): Result {
    const st = s.mech as St;
    const n = zoneCount(def);
    const target = id === BEAM_NEXT ? (st.zone + 1) % n : id;
    if (!Number.isInteger(target) || target < 0 || target >= n) return { ok: false, reason: 'invalid' };
    if (st.t > 0) return { ok: false, reason: 'cooldown' };
    if (target === st.zone) return { ok: false, reason: 'invalid' };
    st.zone = target as St['zone'];
    st.t = def.travel;
    st.moves++;
    rebuild(s, def, st);
    const c = zoneCenter(s, def, target);
    emit(s, { t: 'mech', k: 'beamMove', a: target, b: 0, x: c.x, z: c.z });
    return { ok: true };
  },
};

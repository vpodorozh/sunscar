// MIRAGE HOLLOW grove pads and fords (MAPS2 §2.2). A turret on an irrigated pad grows one stage per cleared wave
// (damage and range multipliers through MechCore.padDmg / padRange); selling or replacing it resets the pad. Fords
// slow ground enemies wading through a lane interval.
import { ENEMIES } from '../data/enemies';
import { emit } from '../events';
import type { MechanicDef, MechState } from '../types';
import { addSlow, changed, type MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'grove' }>;
type St = Extract<MechState, { kind: 'grove' }>;

/** Enemy.data key (reserved for the ford splash): 1 while inside a ford. */
const FD = 'fd';

function rebuild(st: St, def: Def, n: number): void {
  const dmg = new Array<number>(n).fill(1);
  const rng = new Array<number>(n).fill(1);
  for (const p of def.pads) {
    dmg[p] = 1 + def.dmgPerStage * st.stage[p]!;
    rng[p] = 1 + def.rangePerStage * st.stage[p]!;
  }
  if (changed(st.padDmg, dmg)) st.padDmg = dmg;
  if (changed(st.padRange, rng)) st.padRange = rng;
}

export const GROVE: MechanicKind<Def> = {
  create(s, def) {
    const n = s.pads.length;
    const st: St = {
      kind: 'grove', stage: new Array<number>(n).fill(0), owner: new Array<number>(n).fill(-1), cleared: s.stats.wavesCleared,
    };
    rebuild(st, def, n);
    return st;
  },

  update(s, def) {
    const st = s.mech as St;
    for (const p of def.pads) {
      const pad = s.pads[p]!;
      const cur = pad.turretId ?? -1;
      if (cur === st.owner[p]) continue;
      if (st.owner[p]! >= 0 && st.stage[p]! > 0) emit(s, { t: 'mech', k: 'wither', a: p, b: st.stage[p]!, x: pad.x, z: pad.z });
      st.owner[p] = cur;
      st.stage[p] = 0;
    }
    const gained = s.stats.wavesCleared - st.cleared;
    if (gained > 0) {
      st.cleared = s.stats.wavesCleared;
      for (const p of def.pads) {
        if (st.owner[p]! < 0 || st.stage[p]! >= def.maxStage) continue;
        st.stage[p] = Math.min(def.maxStage, st.stage[p]! + gained);
        const pad = s.pads[p]!;
        emit(s, { t: 'mech', k: 'grow', a: p, b: st.stage[p]!, x: pad.x, z: pad.z });
      }
    }
    rebuild(st, def, s.pads.length);
  },

  auras(s, def) {
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const ed = ENEMIES[e.type];
      if (ed.flying) continue;
      let inside = false;
      if (!e.burrowed) {
        for (const f of def.fords) {
          if (e.lane === f.lane && e.dist >= f.from && e.dist <= f.to) { inside = true; break; }
        }
      }
      if (inside) {
        addSlow(e, def.fordSlow); // bosses get half through BOSS_SLOW_FACTOR in enemySpeed
        if (e.data?.[FD] !== 1) {
          (e.data ??= {})[FD] = 1;
          emit(s, { t: 'mech', k: 'ford', a: e.id, b: 0, x: e.x, z: e.z });
        }
      } else if (e.data?.[FD] === 1) {
        e.data[FD] = 0;
      }
    }
  },
};

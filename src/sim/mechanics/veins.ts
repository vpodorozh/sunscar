// VEINFALL vein pads (docs/tech/CAMPAIGN.md §3.3). OWNER: package D. Kills credited to a turret standing on a vein pad
// pay a bonus (round(bounty × bonus), capped by what is left in that vein) until the vein is spent. Selling or
// replacing the turret keeps the vein's reserve (the seam belongs to the pad). No player action, no randomness.
import { addMoney } from '../economy';
import { emit } from '../events';
import type { MechanicDef, MechState } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'veins' }>;
type St = Extract<MechState, { kind: 'veins' }>;

export const VEINS: MechanicKind<Def> = {
  create(_s, def): St {
    return { kind: 'veins', left: def.pads.map(() => def.reserve), paid: 0 };
  },

  update() { /* everything happens on a kill */ },

  death(s, def, e, bounty) {
    if (e.lastHitBy < 0 || bounty <= 0) return;
    const st = s.mech as St;
    const t = s.turrets.find((x) => x.id === e.lastHitBy);
    if (!t) return;
    const i = def.pads.indexOf(t.padId);
    if (i < 0) return;
    const left = st.left[i]!;
    if (left <= 0) return;
    const extra = Math.min(left, Math.round(bounty * def.bonus));
    if (extra <= 0) return;
    st.left[i] = left - extra;
    st.paid += extra;
    addMoney(s, extra, true);
    emit(s, { t: 'mech', k: 'vein', a: t.padId, b: extra, x: e.x, z: e.z });
    if (st.left[i] === 0) {
      const pad = s.pads[t.padId]!;
      emit(s, { t: 'mech', k: 'veinDry', a: t.padId, b: 0, x: pad.x, z: pad.z });
    }
  },
};

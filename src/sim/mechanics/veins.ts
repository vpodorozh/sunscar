// VEINFALL vein pads (docs/tech/CAMPAIGN.md §3.3). OWNER: package D.
// P0 stub: the state contract and the registry entry. Kills credited to a turret on a vein pad pay a bonus through the
// `death` hook (filled by package D, rules of §3.3). No player action, no randomness.
import type { MechanicDef, MechState } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'veins' }>;
type St = Extract<MechState, { kind: 'veins' }>;

export const VEINS: MechanicKind<Def> = {
  create(_s, def): St {
    return { kind: 'veins', left: def.pads.map(() => def.reserve), paid: 0 };
  },
  update() { /* package D */ },
  death() { /* package D */ },
};

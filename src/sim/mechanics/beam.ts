// MIRROR FLATS sun beam (docs/tech/CAMPAIGN.md §3.1). OWNER: package C.
// P0 stub: the state contract and the registry entry. The beam starts on zone 0, lit (t = 0); update / action /
// padDmg are filled by package C (rules of §3.1). No randomness.
import type { MechanicDef, MechState } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'beam' }>;
type St = Extract<MechState, { kind: 'beam' }>;

export const BEAM: MechanicKind<Def> = {
  create(): St {
    return { kind: 'beam', zone: 0, t: 0, moves: 0, burned: 0 };
  },
  update() { /* package C */ },
  action() { return { ok: false, reason: 'invalid' }; }, // package C: ids 0–3 select a zone, 15 = next
};

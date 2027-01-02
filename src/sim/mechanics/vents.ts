// EMERALD TERRACES pressure vents (docs/tech/CAMPAIGN.md §3.2). OWNER: package C.
// P0 stub: the state contract and the registry entry. Kills feed vents through the `death` hook; update erupts them
// (filled by package C, rules of §3.2). No player action, no randomness.
import type { MechanicDef, MechState } from '../types';
import type { MechanicKind } from './types';

type Def = Extract<MechanicDef, { kind: 'vents' }>;
type St = Extract<MechState, { kind: 'vents' }>;

export const VENTS: MechanicKind<Def> = {
  create(_s, def): St {
    const n = def.vents.length;
    return { kind: 'vents', p: new Array<number>(n).fill(0), cd: new Array<number>(n).fill(0), idle: new Array<number>(n).fill(0), eruptions: 0, hit: 0 };
  },
  update() { /* package C */ },
  death() { /* package C */ },
};

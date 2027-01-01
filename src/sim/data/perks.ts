// Arsenal perks (PHASE2 §C.2, DESIGN §18). Each perk is one small, single-rank change to one RunMods field.
// Permanent power is capped by the slot count (PERK_SLOT_CAP equipped at once): 3 × ≤ 5 % ≈ +15 %.
// Starting values; tune only together with the DESIGN §18 table.
import type { PerkId, RunMods } from '../types';

/** Numeric RunMods fields a perk may touch. */
export type PerkField =
  | 'startMoneyMult' | 'sellRefund' | 'startCore' | 'earlyCallMult' | 'cannonCdMult' | 'overchargeDurMult'
  | 'bountyMult' | 'buildCostMult' | 'orbitalRadiusMult' | 'orbitalCdMult' | 'upgradeCostMult' | 'turretRangeMult';

export interface PerkDef {
  id: PerkId;
  field: PerkField & keyof RunMods;
  /** mul: field × value · add: field + value */
  op: 'mul' | 'add';
  value: number;
  /** Price in Cores. */
  price: number;
  /** Short display name (caps, no lore). */
  name: string;
  /** One-line effect text. */
  effect: string;
}

/** Perks applied at most (equip slots; the sim clamps too). */
export const PERK_SLOT_CAP = 3;

export const PERKS: Record<PerkId, PerkDef> = {
  veins: { id: 'veins', field: 'startMoneyMult', op: 'mul', value: 1.05, price: 60, name: 'VEINS', effect: '+5% starting Solite' },
  salvage: { id: 'salvage', field: 'sellRefund', op: 'add', value: 0.05, price: 60, name: 'SALVAGE', effect: '+5% sell refund' },
  walls: { id: 'walls', field: 'startCore', op: 'add', value: 1, price: 60, name: 'WALLS', effect: '+1 Core' },
  signal: { id: 'signal', field: 'earlyCallMult', op: 'mul', value: 1.05, price: 60, name: 'SIGNAL', effect: '+5% early-call bonus' },
  breech: { id: 'breech', field: 'cannonCdMult', op: 'mul', value: 0.95, price: 90, name: 'BREECH', effect: '-5% cannon cooldown' },
  longburn: { id: 'longburn', field: 'overchargeDurMult', op: 'mul', value: 1.05, price: 90, name: 'LONGBURN', effect: '+5% Overcharge time' },
  bounty: { id: 'bounty', field: 'bountyMult', op: 'mul', value: 1.03, price: 90, name: 'BOUNTY', effect: '+3% kill bounty' },
  prefab: { id: 'prefab', field: 'buildCostMult', op: 'mul', value: 0.97, price: 90, name: 'PREFAB', effect: '-3% build cost' },
  widelance: { id: 'widelance', field: 'orbitalRadiusMult', op: 'mul', value: 1.05, price: 120, name: 'WIDE LANCE', effect: '+5% Orbital radius' },
  capacitor: { id: 'capacitor', field: 'orbitalCdMult', op: 'mul', value: 0.95, price: 120, name: 'CAPACITOR', effect: '-5% Orbital cooldown' },
  tooling: { id: 'tooling', field: 'upgradeCostMult', op: 'mul', value: 0.96, price: 120, name: 'TOOLING', effect: '-4% turret upgrade cost' },
  optics: { id: 'optics', field: 'turretRangeMult', op: 'mul', value: 1.03, price: 120, name: 'OPTICS', effect: '+3% turret range' },
};

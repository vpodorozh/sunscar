// Gauntlet boons (roadmap 3.5, PHASE3 §P3-D). Pure data: each boon is one short card (name + one line) whose effect
// writes into RunMods (sim/boons.ts applyBoon) or a Gauntlet hook field read at a `// mods:` site. BOON_IDS order is
// part of determinism (offer draw, bot fallback): APPEND-ONLY.
import type { RunMods, TurretType } from '../types';

export const BOON_IDS = [
  'hotrounds', 'hairtrigger', 'longsight', 'bountyhunter', 'stormtithe', 'salvagerig', 'partinggift', 'prefab',
  'machinist', 'warchest', 'patchwalls', 'heavyshells', 'thundershell', 'quickbreech', 'widelance', 'sunspear',
  'longburn', 'surgelock', 'twintubes', 'pulsefocus', 'lancefocus', 'flakfocus', 'arcfocus', 'coolheads', 'dividend',
  'railfocus', 'minefocus',
] as const;
export type BoonId = (typeof BOON_IDS)[number];

/** Numeric RunMods fields a boon may multiply or add to. */
export type BoonNumField =
  | 'turretDmgMult' | 'fireRateMult' | 'turretRangeMult' | 'bountyMult' | 'stormBountyMult' | 'sellRefund' | 'sellBlast'
  | 'buildCostMult' | 'upgradeCostMult' | 'cannonDmgMult' | 'cannonChain' | 'cannonCdMult' | 'orbitalRadiusMult'
  | 'orbitalDmgMult' | 'overchargeDurMult' | 'abilityCdMult' | 'clearBonusMult';

export type BoonEffect =
  | { k: 'mul' | 'add'; field: BoonNumField & keyof RunMods; v: number }
  | { k: 'flag'; field: 'overchargeWave' }
  /** typeDmgMult[type] × v */
  | { k: 'typeDmg'; type: TurretType; v: number }
  /** echoShots[type] + v */
  | { k: 'echo'; type: TurretType; v: number }
  /** Solite now: base + perWave × draft wave. */
  | { k: 'money'; base: number; perWave: number }
  /** Core now (never above the run's startCore). */
  | { k: 'core'; v: number };

/**
 * When a boon is live (offered). Every boon must change something the moment it is picked or at the next shot, so a
 * pick is never dead: turret-specific boons need that turret on the field, ability boons need the ability.
 */
export type BoonNeed =
  | 'turrets' // at least one turret built
  | 'cannon' // RunMods.cannonEnabled
  | 'overcharge' // Overcharge not already permanent
  | 'damaged' // coreHp < startCore
  | 'freePad' // an empty pad and the pad limit not reached
  | 'upgradable' // a turret below level 4
  | 'refund' // sellRefund can still grow
  | { type: TurretType };

/** Card accent family (UI colour only). */
export type BoonKind = 'fire' | 'econ' | 'power' | 'core';

export interface BoonDef {
  id: BoonId;
  /** Card title, caps, ≤ 14 chars. */
  name: string;
  /** One line, ≤ 28 chars. */
  line: string;
  kind: BoonKind;
  /** Stack cap (picks per run). */
  cap: number;
  /** Relative offer weight. */
  weight: number;
  needs: BoonNeed[];
  effects: BoonEffect[];
  /** Bot pick priority (lower first). */
  bot: number;
}

/** Sold-turret blast: damage = spent × SELL_BLAST_DMG × sellBlast stacks, radius SELL_BLAST_RADIUS. */
export const SELL_BLAST_DMG = 0.6;
export const SELL_BLAST_RADIUS = 6;
/** Cannon chain lightning: each jump hits for cannon damage × CHAIN_DMG, jump range CHAIN_JUMP. */
export const CHAIN_DMG = 0.5;
export const CHAIN_JUMP = 9;
/** Boon cards per draft. */
export const DRAFT_SIZE = 3;
/** Salt mixed into the draft seed so offers never correlate with the endless wave generator (same mixSeed key). */
export const DRAFT_SALT = 0x5b0a7;
/** sellRefund ceiling for Salvage Rig. */
export const REFUND_CAP = 0.95;

const d = (b: BoonDef): BoonDef => b;

export const BOONS: Record<BoonId, BoonDef> = {
  hotrounds: d({ id: 'hotrounds', name: 'HOT ROUNDS', line: '+12% turret damage', kind: 'fire', cap: 5, weight: 10, needs: ['turrets'], effects: [{ k: 'mul', field: 'turretDmgMult', v: 1.12 }], bot: 2 }),
  hairtrigger: d({ id: 'hairtrigger', name: 'HAIR TRIGGER', line: '+10% fire rate', kind: 'fire', cap: 5, weight: 10, needs: ['turrets'], effects: [{ k: 'mul', field: 'fireRateMult', v: 1.1 }], bot: 1 }),
  longsight: d({ id: 'longsight', name: 'LONG SIGHT', line: '+8% turret range', kind: 'fire', cap: 3, weight: 8, needs: ['turrets'], effects: [{ k: 'mul', field: 'turretRangeMult', v: 1.08 }], bot: 6 }),
  bountyhunter: d({ id: 'bountyhunter', name: 'BOUNTY HUNTER', line: '+15% kill bounty', kind: 'econ', cap: 4, weight: 8, needs: [], effects: [{ k: 'mul', field: 'bountyMult', v: 1.15 }], bot: 8 }),
  stormtithe: d({ id: 'stormtithe', name: 'STORM TITHE', line: 'Storm kills pay x2', kind: 'econ', cap: 1, weight: 6, needs: [], effects: [{ k: 'mul', field: 'stormBountyMult', v: 2 }], bot: 12 }),
  salvagerig: d({ id: 'salvagerig', name: 'SALVAGE RIG', line: '+10% sell refund', kind: 'econ', cap: 3, weight: 5, needs: ['turrets', 'refund'], effects: [{ k: 'add', field: 'sellRefund', v: 0.1 }], bot: 24 }),
  partinggift: d({ id: 'partinggift', name: 'PARTING GIFT', line: 'Sold turrets explode', kind: 'fire', cap: 3, weight: 5, needs: ['turrets'], effects: [{ k: 'add', field: 'sellBlast', v: 1 }], bot: 25 }),
  prefab: d({ id: 'prefab', name: 'PREFAB', line: '-12% build cost', kind: 'econ', cap: 3, weight: 7, needs: ['freePad'], effects: [{ k: 'mul', field: 'buildCostMult', v: 0.88 }], bot: 11 }),
  machinist: d({ id: 'machinist', name: 'MACHINIST', line: '-12% upgrade cost', kind: 'econ', cap: 3, weight: 7, needs: ['upgradable'], effects: [{ k: 'mul', field: 'upgradeCostMult', v: 0.88 }], bot: 7 }),
  warchest: d({ id: 'warchest', name: 'WAR CHEST', line: 'Solite now', kind: 'econ', cap: 99, weight: 6, needs: [], effects: [{ k: 'money', base: 150, perWave: 15 }], bot: 10 }),
  patchwalls: d({ id: 'patchwalls', name: 'PATCH WALLS', line: '+5 Core', kind: 'core', cap: 99, weight: 7, needs: ['damaged'], effects: [{ k: 'core', v: 5 }], bot: 0 }),
  heavyshells: d({ id: 'heavyshells', name: 'HEAVY SHELLS', line: '+40% cannon damage', kind: 'power', cap: 3, weight: 6, needs: ['cannon'], effects: [{ k: 'mul', field: 'cannonDmgMult', v: 1.4 }], bot: 14 }),
  thundershell: d({ id: 'thundershell', name: 'THUNDER SHELL', line: 'Cannon chains lightning', kind: 'power', cap: 3, weight: 6, needs: ['cannon'], effects: [{ k: 'add', field: 'cannonChain', v: 3 }], bot: 13 }),
  quickbreech: d({ id: 'quickbreech', name: 'QUICK BREECH', line: '-20% cannon cooldown', kind: 'power', cap: 3, weight: 6, needs: ['cannon'], effects: [{ k: 'mul', field: 'cannonCdMult', v: 0.8 }], bot: 15 }),
  widelance: d({ id: 'widelance', name: 'WIDE LANCE', line: '+20% orbital radius', kind: 'power', cap: 3, weight: 5, needs: [], effects: [{ k: 'mul', field: 'orbitalRadiusMult', v: 1.2 }], bot: 17 }),
  sunspear: d({ id: 'sunspear', name: 'SUN SPEAR', line: '+35% orbital damage', kind: 'power', cap: 3, weight: 5, needs: [], effects: [{ k: 'mul', field: 'orbitalDmgMult', v: 1.35 }], bot: 16 }),
  longburn: d({ id: 'longburn', name: 'LONG BURN', line: '+50% Overcharge time', kind: 'power', cap: 3, weight: 5, needs: ['overcharge', 'turrets'], effects: [{ k: 'mul', field: 'overchargeDurMult', v: 1.5 }], bot: 9 }),
  surgelock: d({ id: 'surgelock', name: 'SURGE LOCK', line: 'Overcharge lasts the wave', kind: 'power', cap: 1, weight: 4, needs: ['overcharge', 'turrets'], effects: [{ k: 'flag', field: 'overchargeWave' }], bot: 3 }),
  twintubes: d({ id: 'twintubes', name: 'TWIN TUBES', line: 'Mortars fire twice', kind: 'fire', cap: 1, weight: 5, needs: [{ type: 'mortar' }], effects: [{ k: 'echo', type: 'mortar', v: 1 }], bot: 4 }),
  pulsefocus: d({ id: 'pulsefocus', name: 'PULSE FOCUS', line: '+30% Pulse damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'pulse' }], effects: [{ k: 'typeDmg', type: 'pulse', v: 1.3 }], bot: 5 }),
  lancefocus: d({ id: 'lancefocus', name: 'LANCE FOCUS', line: '+30% Lance damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'lance' }], effects: [{ k: 'typeDmg', type: 'lance', v: 1.3 }], bot: 5 }),
  flakfocus: d({ id: 'flakfocus', name: 'FLAK FOCUS', line: '+30% Flak damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'flak' }], effects: [{ k: 'typeDmg', type: 'flak', v: 1.3 }], bot: 5 }),
  arcfocus: d({ id: 'arcfocus', name: 'ARC FOCUS', line: '+30% Arc damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'arc' }], effects: [{ k: 'typeDmg', type: 'arc', v: 1.3 }], bot: 5 }),
  coolheads: d({ id: 'coolheads', name: 'COOL HEADS', line: '-15% ability cooldowns', kind: 'power', cap: 3, weight: 6, needs: [], effects: [{ k: 'mul', field: 'abilityCdMult', v: 0.85 }], bot: 18 }),
  dividend: d({ id: 'dividend', name: 'DIVIDEND', line: '+50% wave-clear bonus', kind: 'econ', cap: 3, weight: 6, needs: [], effects: [{ k: 'mul', field: 'clearBonusMult', v: 1.5 }], bot: 19 }),
  railfocus: d({ id: 'railfocus', name: 'RAIL FOCUS', line: '+30% Rail damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'rail' }], effects: [{ k: 'typeDmg', type: 'rail', v: 1.3 }], bot: 5 }),
  minefocus: d({ id: 'minefocus', name: 'MINE FOCUS', line: '+30% Mine damage', kind: 'fire', cap: 3, weight: 5, needs: [{ type: 'mine' }], effects: [{ k: 'typeDmg', type: 'mine', v: 1.3 }], bot: 5 }),
};

export function isBoonId(v: unknown): v is BoonId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(BOONS, v);
}

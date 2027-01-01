// Mutators as data (PHASE2 §B.2, DESIGN §17). Each entry: RunMods operations, a score multiplier and a display
// name / glyph. airraid and twinworms also act per wave through transformWave (sim/mutators.ts).
import type { MutatorId, RunMods } from '../types';

/** Armor added to ground, non-boss enemies by Ironclad. */
export const IRONCLAD_ARMOR = 6;
/** Air Raid: every Nth wave gets an extra flyer group worth AIR_RAID_SHARE of the wave's (non-boss) bounty. */
export const AIR_RAID_EVERY = 3;
export const AIR_RAID_SHARE = 0.5;
/** Air Raid switches its flyer from flitwings to gunships from this wave on. */
export const AIR_RAID_GUNSHIP_FROM = 11;
/** Twin Worms: delay (s) of the duplicated boss group. */
export const TWIN_WORMS_DELAY = 10;

type NumKey = { [K in keyof RunMods]-?: RunMods[K] extends number ? K : never }[keyof RunMods];
type BoolKey = { [K in keyof RunMods]-?: RunMods[K] extends boolean ? K : never }[keyof RunMods];

/** One RunMods operation: multiply, add, or set a field. */
export type ModOp =
  | { k: NumKey; op: 'mul' | 'add' | 'set'; v: number }
  | { k: BoolKey; op: 'set'; v: boolean }
  | { k: 'padLimit'; op: 'set'; v: number | null };

export interface MutatorDef {
  id: MutatorId;
  name: string;
  /** Short mark for chips and toggles (ASCII / simple glyph). */
  glyph: string;
  ops: ModOp[];
  scoreMult: number;
}

export const MUTATORS: Record<MutatorId, MutatorDef> = {
  swarm: { id: 'swarm', name: 'SWARM', glyph: '⁂', scoreMult: 1.1, ops: [{ k: 'enemyCountMult', op: 'mul', v: 2 }, { k: 'enemyHpMult', op: 'mul', v: 0.5 }] },
  glass: { id: 'glass', name: 'GLASS CORE', glyph: '◇', scoreMult: 2, ops: [{ k: 'startCore', op: 'set', v: 5 }] },
  blackout: { id: 'blackout', name: 'BLACKOUT', glyph: '◐', scoreMult: 1.2, ops: [{ k: 'stormAlways', op: 'set', v: true }] },
  ironclad: { id: 'ironclad', name: 'IRONCLAD', glyph: '▣', scoreMult: 1.25, ops: [{ k: 'enemyArmorAdd', op: 'add', v: IRONCLAD_ARMOR }] },
  nobastion: { id: 'nobastion', name: 'NO BASTION', glyph: '⊘', scoreMult: 1.3, ops: [{ k: 'cannonEnabled', op: 'set', v: false }] },
  richveins: { id: 'richveins', name: 'RICH VEINS', glyph: '◆', scoreMult: 0.8, ops: [{ k: 'startMoneyMult', op: 'mul', v: 2 }, { k: 'bountyMult', op: 'mul', v: 0.8 }] },
  fastforward: { id: 'fastforward', name: 'FAST FORWARD', glyph: '»', scoreMult: 1.15, ops: [{ k: 'nextWaveTimerMult', op: 'mul', v: 0.5 }] },
  airraid: { id: 'airraid', name: 'AIR RAID', glyph: '⋀', scoreMult: 1.2, ops: [{ k: 'airRaid', op: 'set', v: true }] },
  twinworms: { id: 'twinworms', name: 'TWIN WORMS', glyph: '∞', scoreMult: 1.3, ops: [{ k: 'extraBoss', op: 'set', v: true }] },
  budget: { id: 'budget', name: 'BUDGET', glyph: '▥', scoreMult: 1.25, ops: [{ k: 'padLimit', op: 'set', v: 10 }] },
  overclock: { id: 'overclock', name: 'OVERCLOCK', glyph: 'ϟ', scoreMult: 1.1, ops: [{ k: 'overchargePermanent', op: 'set', v: true }, { k: 'abilityCdMult', op: 'mul', v: 2 }] },
};

/** Apply one operation to a RunMods object (pure helper shared by the builder and its tests). */
export function applyOp(m: RunMods, o: ModOp): void {
  const r = m as unknown as Record<string, unknown>;
  if (o.op === 'mul') r[o.k] = (r[o.k] as number) * o.v;
  else if (o.op === 'add') r[o.k] = (r[o.k] as number) + o.v;
  else r[o.k] = o.v;
}

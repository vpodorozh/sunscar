// Campaign missions as data (docs/tech/CAMPAIGN.md §1.3, §4.1). OWNER: package D. Goal numbers are tuned with the bot
// inside the §7.1 bands (tests/balance/missions.test.ts, docs/BALANCE.md §11); HP knobs live in waves/campaign.ts.
// PUBLISHED DATA once 1.3.0 ships: a change to a mission's waves, seed or rule breaks stored replays of it, so a later
// retune adds a new id (MISSION_IDS is append-only). Mission 9 shipped with the fortress-only rule (padLimit 0).
import type { ModOp } from './mutators';
import type { DifficultyId, MapId, MissionId, MutatorId, TurretType, WaveDef } from '../types';
import { MISSION_IDS } from '../ids';
import { CAMPAIGN_WAVES } from './waves/campaign';

/** A mission goal: one icon and one number (§1.2). */
export type GoalDef =
  | { k: 'leaks'; max: number } | { k: 'core'; min: number } | { k: 'turrets'; max: number }
  | { k: 'boss'; max: number } | { k: 'time'; max: number } | { k: 'combo'; min: number };

export interface MissionDef {
  id: MissionId; name: string; seed: number;
  map: MapId; difficulty: DifficultyId; mutators: MutatorId[];
  /** Wave i + 1; finalWave = waves.length. */
  waves: WaveDef[];
  /** Start Solite; null = the usual rule. */
  money: number | null;
  /** Existing RunMods fields only (padLimit, bossHpMult, cannonCdMult, …), applied after everything else. */
  ops: readonly ModOp[];
  /** null = every available turret. */
  allow: readonly TurretType[] | null;
  /** Fortress Works usable (forge / fortify / flash). */
  fort: boolean;
  /** Fortress Works installed at the start (sim/fortress.ts seedFort). */
  fortSeed?: { battery?: number; plating?: number };
  goals: [GoalDef, GoalDef];
  /** The mission that must have a star first (null = open from the start). */
  after: MissionId | null;
  side: boolean;
  /** Reference build for the balance bot [padId, type] (absent: autoPlan over `allow`). */
  botPlan?: [number, TurretType][];
}

const BASE6: readonly TurretType[] = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'];
/** Mission seeds: 7301 … 7310 in MISSION_IDS order. */
const seedOf = (id: MissionId): number => 7301 + MISSION_IDS.indexOf(id);

type Row = Omit<MissionDef, 'id' | 'seed' | 'waves' | 'side'> & { side?: boolean };

const ROWS: Record<MissionId, Row> = {
  m01: {
    name: 'FIRST LIGHT', map: 'scar', difficulty: 'recruit', mutators: [], money: null, ops: [],
    allow: ['pulse', 'mortar'], fort: false, goals: [{ k: 'leaks', max: 0 }, { k: 'time', max: 120 }], after: null,
  },
  m02: {
    name: 'CHAIN REACTION', map: 'mirage', difficulty: 'recruit', mutators: ['swarm'], money: null, ops: [],
    allow: ['pulse', 'mortar', 'arc'], fort: false, goals: [{ k: 'combo', min: 100 }, { k: 'leaks', max: 2 }], after: 'm01',
  },
  m03: {
    name: 'CLEAR SKIES', map: 'glasspan', difficulty: 'veteran', mutators: ['airraid'], money: null, ops: [],
    allow: ['pulse', 'flak', 'stasis'], fort: false, goals: [{ k: 'leaks', max: 1 }, { k: 'turrets', max: 12 }], after: 'm02',
  },
  m04: {
    name: 'HIGH GROUND', map: 'wadi', difficulty: 'veteran', mutators: [], money: null, ops: [],
    allow: ['pulse', 'mortar', 'lance', 'stasis'], fort: false, goals: [{ k: 'core', min: 15 }, { k: 'time', max: 149 }], after: 'm03',
  },
  m05: {
    name: 'DEEP TREMOR', map: 'scar', difficulty: 'veteran', mutators: [], money: null, ops: [{ k: 'bossHpMult', op: 'mul', v: 1.5 }],
    allow: BASE6, fort: false, goals: [{ k: 'boss', max: 72 }, { k: 'leaks', max: 0 }], after: 'm04',
  },
  s01: {
    name: 'SIX GUNS', map: 'twinmaw', difficulty: 'veteran', mutators: [], money: 500, ops: [{ k: 'padLimit', op: 'set', v: 6 }],
    allow: BASE6, fort: false, goals: [{ k: 'core', min: 15 }, { k: 'combo', min: 100 }], after: 'm05', side: true,
  },
  m06: {
    name: 'SWITCHYARD', map: 'nightbloom', difficulty: 'veteran', mutators: ['fastforward'], money: null, ops: [],
    allow: BASE6, fort: false, goals: [{ k: 'leaks', max: 2 }, { k: 'time', max: 250 }], after: 'm05',
  },
  m07: {
    name: 'DEAD LINE', map: 'twinmaw', difficulty: 'veteran', mutators: ['ironclad'], money: 700, ops: [],
    allow: ['pulse', 'stasis', 'rail', 'mine'], fort: false, goals: [{ k: 'leaks', max: 2 }, { k: 'turrets', max: 21 }], after: 'm06',
  },
  m08: {
    name: "GIANT'S WALK", map: 'glasspan', difficulty: 'veteran', mutators: ['blackout'], money: 1400, ops: [],
    allow: null, fort: true, goals: [{ k: 'boss', max: 56 }, { k: 'core', min: 18 }], after: 'm07',
  },
  m09: {
    name: 'LAST WALL', map: 'scar', difficulty: 'veteran', mutators: [], money: 1200,
    ops: [{ k: 'padLimit', op: 'set', v: 0 }, { k: 'cannonCdMult', op: 'mul', v: 0.6 }],
    allow: [], fort: true, fortSeed: { battery: 4, plating: 4 }, goals: [{ k: 'core', min: 4 }, { k: 'time', max: 181 }], after: 'm08',
  },
};

export const MISSIONS: Record<MissionId, MissionDef> = Object.fromEntries(
  MISSION_IDS.map((id): [MissionId, MissionDef] => {
    const { side = false, ...r } = ROWS[id];
    return [id, { ...r, id, seed: seedOf(id), waves: CAMPAIGN_WAVES[id], side }];
  }),
) as Record<MissionId, MissionDef>;

/** Campaign order for the UI: the nine main missions, then the side mission(s). */
export const MAIN_MISSIONS: readonly MissionId[] = MISSION_IDS.filter((id) => !MISSIONS[id].side);
export const SIDE_MISSIONS: readonly MissionId[] = MISSION_IDS.filter((id) => MISSIONS[id].side);
/** The finale: winning it finishes the campaign (§1.1). */
export const FINAL_MISSION: MissionId = 'm09';

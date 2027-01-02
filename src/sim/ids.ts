// Ordered id lists for phase-2 run options (PHASE2 §A.3). The ORDER is part of the run-code format (P2-D packs
// indices / bitmasks), so these lists are APPEND-ONLY: never reorder, rename or remove an entry.

export const MAP_IDS = [
  'scar', 'glasspan', 'twinmaw', 'gen', 'mirage', 'wadi', 'nightbloom',
  'mirror', 'terraces', 'veinfall', // CAMPAIGN §4.1: the three reward maps (registered by packages C / D)
] as const; // registry: sim/data/maps; 'gen' = P4-F generated map (GameConfig.mapSeed)
export const LENGTH_IDS = ['skirmish', 'siege'] as const;
export const DIFFICULTY_IDS = ['recruit', 'veteran', 'scorched'] as const;
export const MUTATOR_IDS = [
  'swarm', 'glass', 'blackout', 'ironclad', 'nobastion', 'richveins', 'fastforward', 'airraid', 'twinworms', 'budget', 'overclock',
] as const;
export const PERK_IDS = [
  'veins', 'breech', 'salvage', 'widelance', 'capacitor', 'longburn', 'bounty', 'walls', 'signal', 'tooling', 'optics', 'prefab',
] as const;

/** CAMPAIGN §4.1: mission ids. APPEND-ONLY: the index is packed in replay links (app/replayCode.ts flag bit 5). */
export const MISSION_IDS = ['m01', 'm02', 'm03', 'm04', 'm05', 's01', 'm06', 'm07', 'm08', 'm09'] as const;

export type MapId = (typeof MAP_IDS)[number];
export type LengthId = (typeof LENGTH_IDS)[number];
export type DifficultyId = (typeof DIFFICULTY_IDS)[number];
export type MutatorId = (typeof MUTATOR_IDS)[number];
export type PerkId = (typeof PERK_IDS)[number];
export type MissionId = (typeof MISSION_IDS)[number];

const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
export const isMapId = (v: unknown): v is MapId => has(MAP_IDS, v);
export const isLengthId = (v: unknown): v is LengthId => has(LENGTH_IDS, v);
export const isDifficultyId = (v: unknown): v is DifficultyId => has(DIFFICULTY_IDS, v);
export const isMutatorId = (v: unknown): v is MutatorId => has(MUTATOR_IDS, v);
export const isPerkId = (v: unknown): v is PerkId => has(PERK_IDS, v);
export const isMissionId = (v: unknown): v is MissionId => has(MISSION_IDS, v);

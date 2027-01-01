// `lastRun` slice (OVERVIEW C-3) — OWNER P2-B (remembered select strip). Readers: P2-D (challenge chip text).
import type { DifficultyId, LengthId, MapId, MutatorId } from '../../sim/types';
import { sharedSlice } from './define';
import { sanitizeLastRun } from './sanitize';

export interface LastRunData {
  map: MapId;
  length: LengthId;
  difficulty: DifficultyId;
  mutators: MutatorId[];
}

export const LAST_RUN_VERSION = 1;

/** App-layer default run (OVERVIEW C-5): Skirmish is a UI choice; the sim default (no fields) is Siege. */
export const DEFAULT_LAST_RUN: Readonly<LastRunData> = { map: 'scar', length: 'skirmish', difficulty: 'veteran', mutators: [] };

export const lastRunSlice = sharedSlice<LastRunData>({
  key: 'lastRun',
  version: LAST_RUN_VERSION,
  defaults: () => ({ ...DEFAULT_LAST_RUN, mutators: [] }),
  sanitize: (v) => sanitizeLastRun(v),
});

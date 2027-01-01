// Run lengths and difficulties as data (PHASE2 §B.2, DESIGN §17). Starting values; tune only to satisfy the
// balance bands (tests/unit/balance.test.ts) and update the DESIGN table in the same commit.
import { FINAL_WAVE, START_CORE } from '../constants';
import type { DifficultyId, LengthId } from '../types';

export interface LengthDef {
  id: LengthId;
  /** Short UI label. */
  name: string;
  /** Wave whose clearance wins the run (endless continuation stays available). */
  finalWave: number;
  /** Boss HP multiplier (RunMods.bossHpMult; absent = 1). P3-F: a Skirmish ends on its boss, so the boss is the test. */
  bossHpMult?: number;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  enemyHpMult: number;
  bountyMult: number;
  /** Core integrity at the start (replaces RunMods.startCore). */
  startCore: number;
  earlyCallMult: number;
  scoreMult: number;
  /** false: arsenal perks are ignored (enforced by buildMods for Scorched). */
  perks: boolean;
}

export const LENGTHS: Record<LengthId, LengthDef> = {
  skirmish: { id: 'skirmish', name: 'SKIRMISH', finalWave: 10, bossHpMult: 2.0 }, // ends on the first Leviathan
  siege: { id: 'siege', name: 'SIEGE', finalWave: FINAL_WAVE },
};

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  recruit: { id: 'recruit', name: 'RECRUIT', enemyHpMult: 0.75, bountyMult: 1.1, startCore: 30, earlyCallMult: 1, scoreMult: 0.75, perks: true },
  veteran: { id: 'veteran', name: 'VETERAN', enemyHpMult: 1, bountyMult: 1, startCore: START_CORE, earlyCallMult: 1, scoreMult: 1, perks: true },
  scorched: { id: 'scorched', name: 'SCORCHED', enemyHpMult: 1.35, bountyMult: 0.9, startCore: 10, earlyCallMult: 1.5, scoreMult: 1.6, perks: false },
};

// Length and difficulty → RunMods (PHASE2 §B.2). Values live in sim/data/modes.ts; signatures and call order
// (buildMods: length → difficulty → mutators → perks) are fixed by P2-A.
import { DIFFICULTIES, LENGTHS } from './data/modes';
import type { DifficultyId, LengthId, RunMods } from './types';

/** undefined = 'siege' (identity). Unknown ids are ignored. */
export function applyLength(m: RunMods, length: LengthId | undefined): void {
  if (length === undefined || length === 'siege') return; // identity (mods.test.ts pins this)
  const def = Object.hasOwn(LENGTHS, length) ? LENGTHS[length] : undefined;
  if (!def) return;
  m.finalWave = def.finalWave;
  if (def.bossHpMult !== undefined) m.bossHpMult *= def.bossHpMult;
}

/** undefined = 'veteran' (identity). Unknown ids are ignored. Multipliers compose; startCore is replaced. */
export function applyDifficulty(m: RunMods, difficulty: DifficultyId | undefined): void {
  if (difficulty === undefined || difficulty === 'veteran') return; // identity (mods.test.ts pins this)
  const d = Object.hasOwn(DIFFICULTIES, difficulty) ? DIFFICULTIES[difficulty] : undefined;
  if (!d) return;
  m.enemyHpMult *= d.enemyHpMult;
  m.bountyMult *= d.bountyMult;
  m.startCore = d.startCore;
  m.earlyCallMult *= d.earlyCallMult;
  m.scoreMult *= d.scoreMult;
}

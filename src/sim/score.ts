// Deterministic run score and grade (roadmap 1.2, PHASE1 §A.2). Pure: reads GameState only.
//
//   base  = W_WAVE·wavesCleared + W_CORE·core + W_EARLY·earlyBonus + W_COMBO·bestCombo + (won ? W_WIN : 0)
//   score = round(base · scoreMult)          scoreMult = s.mods.scoreMult (difficulty × mutators, P2-B)
//
// Grades: S won with no leaks · A won with ≥ aCoreFrac of the starting Core · B won · C lost after clearing
// ≥ cWaveFrac of the final wave · D otherwise. In endless (continued after a victory) the run counts as won and
// keeps adding W_WAVE per wave; the app layer freezes the grade it showed at the moment of victory.
import { FINAL_WAVE, START_CORE } from './constants';
import { GRADE_RULES, GRADES, SCORE_WEIGHTS } from './data/score';
import type { GameState, RunMods } from './types';

export type Grade = (typeof GRADES)[number];

export interface ScoreParts { waves: number; core: number; early: number; combo: number; win: number }

export interface ScoreResult {
  score: number;
  grade: Grade;
  /** Weighted points per input (before scoreMult). */
  parts: ScoreParts;
  won: boolean;
}

/** Score-relevant run modifiers (s.mods, OVERVIEW C-6); a state without them (hand-built in tests) scores as identity. */
type ScoreMods = Pick<RunMods, 'scoreMult' | 'finalWave' | 'startCore'>;
const IDENTITY: ScoreMods = { scoreMult: 1, finalWave: FINAL_WAVE, startCore: START_CORE };

function modsOf(s: GameState): ScoreMods {
  return (s.mods as RunMods | undefined) ?? IDENTITY;
}

/** The run's final wave (RunMods.finalWave: Skirmish 10, Siege 20). UI reads this instead of FINAL_WAVE. */
export function finalWaveOf(s: GameState): number {
  return modsOf(s).finalWave;
}

/** Won: victory screen, or endless continued after a victory (a run that started past the final wave never won). */
export function hasWon(s: GameState): boolean {
  if (s.phase === 'won') return true;
  return s.endless && (s.config.startWave ?? 1) <= finalWaveOf(s);
}

export function computeScore(s: GameState): ScoreResult {
  const mods = modsOf(s);
  const W = SCORE_WEIGHTS;
  const won = hasWon(s);
  const core = s.phase === 'lost' ? 0 : Math.max(0, s.coreHp);
  const parts: ScoreParts = {
    waves: W.wave * s.stats.wavesCleared,
    core: W.core * core,
    early: W.early * s.stats.earlyBonus,
    combo: W.combo * s.combo.best,
    win: won ? W.win : 0,
  };
  const base = parts.waves + parts.core + parts.early + parts.combo + parts.win;
  const mult = Number.isFinite(mods.scoreMult) ? mods.scoreMult : 1;
  return { score: Math.round(base * mult), grade: gradeOf(s, won, core, mods), parts, won };
}

function gradeOf(s: GameState, won: boolean, core: number, mods: ScoreMods): Grade {
  const startCore = mods.startCore;
  if (won) {
    if (s.stats.leaks === 0) return 'S';
    if (core >= GRADE_RULES.aCoreFrac * startCore) return 'A';
    return 'B';
  }
  if (s.stats.wavesCleared >= GRADE_RULES.cWaveFrac * finalWaveOf(s)) return 'C';
  return 'D';
}

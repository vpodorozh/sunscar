// Score weights and grade thresholds (PHASE1 §A.2, DESIGN §16). Starting values; tune only with the DESIGN table.

/** Points per unit of each score input. */
export const SCORE_WEIGHTS = {
  /** per wave cleared (s.stats.wavesCleared); endless keeps adding it */
  wave: 1000,
  /** per Core HP left at the end (0 on defeat) */
  core: 250,
  /** per Solite of early-call bonus (s.stats.earlyBonus) */
  early: 2,
  /** per step of the best combo (s.combo.best) */
  combo: 25,
  /** flat, once, for holding the final wave */
  win: 5000,
} as const;

/** Grade thresholds as ratios (never raw balance numbers). */
export const GRADE_RULES = {
  /** A: won with at least this fraction of the starting Core */
  aCoreFrac: 0.75,
  /** C: lost after clearing at least this fraction of the final wave */
  cWaveFrac: 0.5,
} as const;

export const GRADES = ['S', 'A', 'B', 'C', 'D'] as const;

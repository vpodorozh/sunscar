import { describe, expect, it } from 'vitest';
import { FINAL_WAVE, START_CORE } from '../../src/sim/constants';
import { GRADE_RULES, SCORE_WEIGHTS as W } from '../../src/sim/data/score';
import { computeScore, hasWon, type ScoreParts } from '../../src/sim/score';
import { toSnapshot } from '../../src/sim/snapshot';
import { createGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { runBot } from './helpers';

/** Synthetic end state. */
function st(over: { phase?: GameState['phase']; waves?: number; core?: number; early?: number; combo?: number; leaks?: number; endless?: boolean } = {}): GameState {
  const s = createGame({ seed: 1 });
  s.phase = over.phase ?? 'lost';
  s.coreHp = over.core ?? (s.phase === 'lost' ? 0 : START_CORE);
  s.stats.wavesCleared = over.waves ?? 0;
  s.stats.earlyBonus = over.early ?? 0;
  s.combo.best = over.combo ?? 0;
  s.stats.leaks = over.leaks ?? 0;
  s.endless = over.endless ?? false;
  return s;
}

const sum = (p: ScoreParts) => p.waves + p.core + p.early + p.combo + p.win;

describe('computeScore', () => {
  it('score is the weighted sum of its parts (weights from data)', () => {
    const s = st({ phase: 'playing', waves: 7, core: 13, early: 41, combo: 33 });
    const r = computeScore(s);
    expect(r.parts).toEqual({ waves: 7 * W.wave, core: 13 * W.core, early: 41 * W.early, combo: 33 * W.combo, win: 0 });
    expect(r.score).toBe(sum(r.parts));
    const won = computeScore(st({ phase: 'won', waves: FINAL_WAVE, core: 9, leaks: 3 }));
    expect(won.parts.win).toBe(W.win);
    expect(won.score).toBe(sum(won.parts));
  });

  it('strictly increases with each input', () => {
    const base = { phase: 'playing' as const, waves: 5, core: 10, early: 10, combo: 10 };
    const b = computeScore(st(base)).score;
    for (const k of ['waves', 'core', 'early', 'combo'] as const) {
      expect(computeScore(st({ ...base, [k]: base[k] + 1 })).score, k).toBeGreaterThan(b);
    }
    expect(computeScore(st({ phase: 'won', waves: 5, core: 10, early: 10, combo: 10 })).score).toBeGreaterThan(b);
  });

  it('a lost run has a zero core part even if coreHp is not zero', () => {
    const r = computeScore(st({ phase: 'lost', waves: 4, core: 5 }));
    expect(r.parts.core).toBe(0);
    expect(r.won).toBe(false);
  });

  it('grades by ratios', () => {
    expect(computeScore(st({ phase: 'won', waves: FINAL_WAVE, core: 1, leaks: 0 })).grade).toBe('S');
    expect(computeScore(st({ phase: 'won', waves: FINAL_WAVE, core: Math.ceil(GRADE_RULES.aCoreFrac * START_CORE), leaks: 2 })).grade).toBe('A');
    expect(computeScore(st({ phase: 'won', waves: FINAL_WAVE, core: Math.ceil(GRADE_RULES.aCoreFrac * START_CORE) - 1, leaks: 9 })).grade).toBe('B');
    const half = Math.ceil(GRADE_RULES.cWaveFrac * FINAL_WAVE);
    expect(computeScore(st({ phase: 'lost', waves: half })).grade).toBe('C');
    expect(computeScore(st({ phase: 'lost', waves: half - 1 })).grade).toBe('D');
  });

  it('endless after a victory counts as won and keeps adding waves', () => {
    const s = st({ phase: 'playing', waves: FINAL_WAVE + 3, core: 10, endless: true });
    expect(hasWon(s)).toBe(true);
    expect(computeScore(s).parts.win).toBe(W.win);
    const lost = st({ phase: 'lost', waves: FINAL_WAVE + 4, endless: true });
    expect(computeScore(lost).parts.waves).toBe((FINAL_WAVE + 4) * W.wave);
    expect(computeScore(lost).won).toBe(true);
    // a run that starts past the final wave never won
    const debug = createGame({ seed: 1, startWave: FINAL_WAVE + 2 });
    expect(debug.endless).toBe(true);
    expect(hasWon(debug)).toBe(false);
  });

  it('scoreMult: absent mods → 1; present → scales and rounds', () => {
    const s = st({ phase: 'playing', waves: 3, core: 7, early: 3, combo: 1 });
    const plain = computeScore(s).score;
    expect((s as unknown as { mods?: unknown }).mods).toBeUndefined();
    (s as unknown as { mods: { scoreMult: number } }).mods = { scoreMult: 1.37 };
    expect(computeScore(s).score).toBe(Math.round(plain * 1.37));
  });

  it('identical seeds give identical scores; the snapshot carries it', () => {
    const a = runBot({ seed: 4 }, 400);
    const b = runBot({ seed: 4 }, 400);
    expect(computeScore(a)).toEqual(computeScore(b));
    expect(toSnapshot(a).score).toBe(computeScore(a).score);
    expect(computeScore(a).score).toBeGreaterThan(0);
  });
});

// P1-0 stats fields used by the score (PHASE1 §A.2): earlyBonus and wavesCleared.
import { describe, expect, it } from 'vitest';
import { callNextWave, startGame } from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { toSnapshot } from '../../src/sim/snapshot';
import { ofType, runBot, stepN } from './helpers';

describe('stats: earlyBonus and wavesCleared', () => {
  it('start at zero and appear in the snapshot', () => {
    const s = createGame({ seed: 1 });
    expect(s.stats.earlyBonus).toBe(0);
    expect(s.stats.wavesCleared).toBe(0);
    const snap = toSnapshot(s, { paused: false, speed: 1 });
    expect(snap.stats).toMatchObject({ earlyBonus: 0, wavesCleared: 0 });
  });

  it('wavesCleared counts waveClear events', () => {
    const s = createGame({ seed: 2 });
    startGame(s);
    let clears = 0;
    for (let i = 0; i < 60 * 200 && s.phase !== 'lost'; i++) clears += ofType(stepN(s, 1), 'waveClear').length;
    expect(clears).toBeGreaterThan(0);
    expect(s.stats.wavesCleared).toBe(clears);
  });

  it('earlyBonus sums the early-call bonuses', () => {
    const s = createGame({ seed: 3 });
    startGame(s);
    let bonus = 0;
    // play until the first inter-wave gap with a running timer, then call early
    for (let i = 0; i < 60 * 300 && s.phase !== 'lost'; i++) {
      stepN(s, 1);
      if (s.phase === 'playing' && s.countdown > 1) {
        const before = s.money;
        expect(callNextWave(s)).toEqual({ ok: true });
        bonus += s.money - before;
        if (bonus > 0) break;
      }
    }
    expect(bonus).toBeGreaterThan(0);
    expect(s.stats.earlyBonus).toBe(bonus);
  });

  it('a full bot run clears waves and earns early bonuses', () => {
    const s = runBot({ seed: 1 });
    expect(s.stats.wavesCleared).toBeGreaterThan(0);
    expect(s.stats.earlyBonus).toBeGreaterThan(0);
  });
});

// Group L: balance targets of PLAN M5 (tuning pass: docs/BALANCE.md).
import { describe, expect, it } from 'vitest';
import { startGame } from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { run, runBot } from './helpers';

const SEEDS = [1, 2, 3, 4, 5];

describe('balance', () => {
  it('a no-turret run is lost by wave 3', () => {
    for (const seed of SEEDS) {
      const s = createGame({ seed });
      startGame(s);
      run(s, 600);
      expect(s.phase).toBe('lost');
      expect(s.wave).toBeLessThanOrEqual(3);
    }
  });

  it('the greedy bot wins with core 1..16 in at least 3 of 5 seeds', () => {
    const good = SEEDS.map((seed) => runBot({ seed })).filter((s) => s.phase === 'won' && s.coreHp >= 1 && s.coreHp <= 16);
    expect(good.length).toBeGreaterThanOrEqual(3);
  });

  it('a build-only bot loses between waves 9 and 15', () => {
    for (const seed of SEEDS) {
      const s = runBot({ seed }, 3600, { upgrades: false });
      expect(s.phase).toBe('lost');
      expect(s.wave).toBeGreaterThanOrEqual(9);
      expect(s.wave).toBeLessThanOrEqual(15);
    }
  });
});

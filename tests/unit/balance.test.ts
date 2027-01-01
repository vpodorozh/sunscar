// Group L: balance targets of PLAN M5 (tuning pass: docs/BALANCE.md).
import { describe, expect, it } from 'vitest';
import { startGame } from '../../src/sim/commands';
import { createGame } from '../../src/sim/state';
import { buildMods } from '../../src/sim/mods';
import { run, runBot } from './helpers';
import { registeredMaps } from '../../src/sim/map';
import { FAST_SEEDS, SEEDS as BAND_SEEDS, bandFor, coreInBand } from '../balance/bands';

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

// P2-B difficulty / length bands (PHASE2 §B.4): Scar, greedy bot, no perks.
describe('balance: difficulty and length', () => {
  it('Recruit: the bot wins every seed', () => {
    for (const seed of SEEDS) expect(runBot({ seed, difficulty: 'recruit' }).phase, `seed ${seed}`).toBe('won');
  });

  it('Veteran is the phase-1 game (explicit fields = absent fields)', () => {
    for (const seed of SEEDS.slice(0, 2)) {
      const a = runBot({ seed });
      const b = runBot({ seed, map: 'scar', length: 'siege', difficulty: 'veteran', mutators: [] });
      expect([b.phase, b.wave, b.coreHp, b.money, b.tick]).toEqual([a.phase, a.wave, a.coreHp, a.money, a.tick]);
    }
  });

  it('Scorched: the bot loses at least 4 of 5, falling within 60–95 % of the run', () => {
    const finalWave = buildMods({ seed: 0, difficulty: 'scorched' }).finalWave;
    const runs = SEEDS.map((seed) => runBot({ seed, difficulty: 'scorched' }));
    const lost = runs.filter((s) => s.phase === 'lost');
    expect(lost.length).toBeGreaterThanOrEqual(4);
    for (const s of lost) {
      expect(s.wave).toBeGreaterThanOrEqual(Math.ceil(0.6 * finalWave));
      expect(s.wave).toBeLessThanOrEqual(Math.floor(0.95 * finalWave));
    }
  });

  it('Skirmish Veteran: the bot wins at least 3 of 5, on the Skirmish final wave', () => {
    const runs = SEEDS.map((seed) => runBot({ seed, length: 'skirmish' }));
    const won = runs.filter((s) => s.phase === 'won');
    expect(won.length).toBeGreaterThanOrEqual(3);
    for (const s of won) expect(s.wave).toBe(s.mods.finalWave);
  });

  it('No Bastion and Budget runs complete', () => {
    for (const mutators of [['nobastion'], ['budget']] as const) {
      const s = runBot({ seed: 1, mutators: [...mutators] });
      expect(['won', 'lost']).toContain(s.phase);
    }
  });
});

// P3-0 fast balance subset (PHASE3 §F.2): every registered map, Siege Veteran, seeds 1–3, against bands v2
// (tests/balance/bands.ts). Win counts scale the 10-seed band minimum to the subset (floor). Full matrix: npm run balance.
describe('balance: bands v2 fast subset', () => {
  for (const map of registeredMaps()) {
    it(`${map}: Siege Veteran greedy bot is inside its band on the fast seeds`, () => {
      const band = bandFor(map, 'siege', 'veteran');
      const runs = FAST_SEEDS.map((seed) => runBot({ seed, map, length: 'siege', difficulty: 'veteran' }));
      const won = runs.filter((s) => s.phase === 'won');
      if (band.minWins !== null) expect(won.length).toBeGreaterThanOrEqual(Math.floor((band.minWins * FAST_SEEDS.length) / BAND_SEEDS.length));
      if (band.winCoreFrac) for (const s of won) expect(coreInBand(s.coreHp, s.mods.startCore, band.winCoreFrac), `core ${s.coreHp}`).toBe(true);
    });
  }
});

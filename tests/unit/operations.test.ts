import { describe, expect, it } from 'vitest';
import { operationReward, scorchedMonth } from '../../src/app/features/operations';
import { isoWeek, monthWeeks, msToNextWeek, OPERATION_EPOCHS, weekIndex, weekMonth, weekOfIndex, weeklyOperation } from '../../src/app/rotation';
import { sanitizeRotation } from '../../src/app/slices/rotation';
import { OP_RULE_IDS, OP_RULES } from '../../src/sim/data/operations';
import { buildMods } from '../../src/sim/mods';
import { isMapRegistered } from '../../src/sim/map';

describe('ISO weeks', () => {
  it.each([
    ['2026-12-28', '2026-W53'], ['2027-01-01', '2026-W53'], ['2027-01-03', '2026-W53'], ['2027-01-04', '2027-W01'],
    ['2027-12-31', '2027-W52'], ['2028-01-03', '2028-W01'], ['2028-12-31', '2028-W52'], ['2029-01-01', '2029-W01'],
    ['2029-12-31', '2030-W01'], ['2032-12-27', '2032-W53'], ['2033-01-02', '2032-W53'], ['2033-01-03', '2033-W01'],
  ])('%s is %s', (day, week) => expect(isoWeek(day)).toBe(week));

  it('round-trips indexes and rejects weeks that do not exist', () => {
    expect(weekIndex('2026-W53')).toBe(0);
    expect(weekIndex('2027-W01')).toBe(1);
    for (let i = 0; i < 500; i += 7) expect(weekIndex(weekOfIndex(i))).toBe(i);
    expect(() => weekIndex('2027-W53')).toThrow();
    expect(() => weekIndex('garbage')).toThrow();
  });

  it('assigns weeks to the month of their Thursday', () => {
    expect(weekMonth('2026-W53')).toBe('2026-12');
    expect(monthWeeks('2026-12')).toEqual(['2026-W53']); // earlier weeks were never published
    expect(monthWeeks('2027-01')).toEqual(['2027-W01', '2027-W02', '2027-W03', '2027-W04']);
    expect(monthWeeks('2027-04')).toHaveLength(5);
  });

  it('counts down to Monday 00:00 UTC', () => {
    expect(msToNextWeek(Date.UTC(2027, 0, 3, 23, 59, 59))).toBe(1000);
    expect(msToNextWeek(Date.UTC(2027, 0, 4))).toBe(7 * 86_400_000);
  });
});

describe('weeklyOperation (pinned: a published week never changes)', () => {
  it('pins', () => {
    expect(['2026-W53', '2027-W01', '2028-W01', '2032-W53'].map(weeklyOperation)).toMatchInlineSnapshot(`
      [
        {
          "difficulty": "veteran",
          "length": "siege",
          "map": "glasspan",
          "mutators": [
            "swarm",
          ],
          "operation": 0,
          "perks": [],
          "rule": "lean",
          "seed": -1928550858,
        },
        {
          "difficulty": "veteran",
          "length": "siege",
          "map": "twinmaw",
          "mutators": [
            "budget",
          ],
          "operation": 1,
          "perks": [],
          "rule": "titan",
          "seed": 831763826,
        },
        {
          "difficulty": "veteran",
          "length": "siege",
          "map": "twinmaw",
          "mutators": [
            "ironclad",
          ],
          "operation": 53,
          "perks": [],
          "rule": "titan",
          "seed": 632948091,
        },
        {
          "difficulty": "veteran",
          "length": "siege",
          "map": "mirage",
          "mutators": [
            "blackout",
          ],
          "operation": 313,
          "perks": [],
          "rule": "titan",
          "seed": -896258305,
        },
      ]
    `);
  });
  it('CAMPAIGN epoch 2027-W04: served weeks keep their operation; the three reward maps join from then on', () => {
    const served = ['2026-W53', '2027-W01', '2027-W02', '2027-W03'].map((w) => {
      const c = weeklyOperation(w);
      return [c.map, c.rule, c.seed];
    });
    expect(served).toEqual([['glasspan', 'lean', -1928550858], ['twinmaw', 'titan', 831763826], ['scar', 'lean', 814986207], ['gen', 'longshot', 798208588]]);
    const before = new Set(Array.from({ length: 4 }, (_, i) => weeklyOperation(weekOfIndex(i)).map));
    const after = new Set(Array.from({ length: 60 }, (_, i) => weeklyOperation(weekOfIndex(weekIndex('2027-W04') + i)).map));
    for (const m of ['mirror', 'terraces', 'veinfall']) {
      expect(before.has(m as never)).toBe(false);
      expect(after.has(m as never)).toBe(true);
    }
  });
  it('is always valid, with one mutator the rule allows', () => {
    for (let i = 0; i < 300; i++) {
      const c = weeklyOperation(weekOfIndex(i));
      expect(c).toEqual(weeklyOperation(weekOfIndex(i)));
      expect(c).toMatchObject({ operation: i, difficulty: 'veteran', perks: [] });
      expect(isMapRegistered(c.map!)).toBe(true);
      expect(c.mutators).toHaveLength(1);
      expect(OP_RULES[c.rule!].excludes).not.toContain(c.mutators![0]);
    }
    expect(OPERATION_EPOCHS[0]!.rules).toEqual(OP_RULE_IDS);
  });
});

describe('rule mods', () => {
  it('no rule or an unknown rule leaves the mods identical', () => {
    const base = buildMods({ seed: 1 });
    expect(buildMods({ seed: 1, rule: undefined })).toEqual(base);
    expect(buildMods({ seed: 1, rule: 'nope' as never })).toEqual(base);
  });
  it('applies on top of difficulty, also on Scorched', () => {
    const base = buildMods({ seed: 1, difficulty: 'scorched' });
    const m = buildMods({ seed: 1, difficulty: 'scorched', rule: 'horde' });
    expect(m.enemyCountMult).toBeCloseTo(base.enemyCountMult * 1.5);
    expect(m.enemyHpMult).toBeCloseTo(base.enemyHpMult * 0.7);
    expect(m.scoreMult).toBeCloseTo(base.scoreMult * 1.15);
    expect(buildMods({ seed: 1, rule: 'skyfire' }).cannonEnabled).toBe(false);
  });
});

describe('rewards', () => {
  const run = (operation: number, difficulty: 'veteran' | 'scorched' = 'veteran') =>
    ({ ...weeklyOperation(weekOfIndex(operation)), difficulty });
  const empty = { medals: {} };

  it('pays the current week in full, past weeks half, once per week and difficulty', () => {
    expect(operationReward(run(2), true, 3, empty, 2)).toEqual({ week: '2027-W02', difficulty: 'veteran', medal: 'win', cores: 40 });
    expect(operationReward(run(2, 'scorched'), true, 0, empty, 2)).toMatchObject({ medal: 'flawless', cores: 60 });
    expect(operationReward(run(1), true, 1, empty, 2)).toMatchObject({ cores: 20 });
    expect(operationReward(run(1, 'scorched'), true, 1, empty, 2)).toMatchObject({ cores: 30 });
    const won = { medals: { '2027-W02': { veteran: 'win' as const } } };
    expect(operationReward(run(2), true, 0, won, 2)).toMatchObject({ medal: 'flawless', cores: 0 });
    expect(operationReward(run(2), true, 5, won, 2)).toMatchObject({ medal: null, cores: 0 });
    expect(operationReward(run(2, 'scorched'), true, 5, won, 2)).toMatchObject({ cores: 60 });
  });

  it('ignores losses, debug runs, future weeks and other runs', () => {
    expect(operationReward(run(2), false, 0, empty, 2)).toBeNull();
    expect(operationReward({ ...run(2), god: true }, true, 0, empty, 2)).toBeNull();
    expect(operationReward({ ...run(2), startMoney: 9999 }, true, 0, empty, 2)).toBeNull();
    expect(operationReward(run(3), true, 0, empty, 2)).toBeNull();
    expect(operationReward({ seed: 1 }, true, 0, empty, 2)).toBeNull();
  });

  it('Scorched Month needs every week of the month on Scorched', () => {
    const medals = Object.fromEntries(monthWeeks('2027-01').map((w) => [w, { scorched: 'win' as const }]));
    expect(scorchedMonth({ medals }, '2027-01')).toEqual({ done: 4, total: 4, earned: true });
    medals['2027-W04'] = { veteran: 'win' } as never;
    expect(scorchedMonth({ medals }, '2027-01')).toEqual({ done: 3, total: 4, earned: false });
  });

  it('sanitizes the stored slice', () => {
    expect(sanitizeRotation({ medals: { '2027-W01': { veteran: 'win', scorched: '<b>' }, '2027-W53': { veteran: 'win' }, x: {} } }))
      .toEqual({ medals: { '2027-W01': { veteran: 'win' } } });
    expect(sanitizeRotation(null)).toEqual({ medals: {} });
  });
});

import { describe, expect, it } from 'vitest';
import { DAILY_EPOCHS, dailyConfig, dayIndex, dayOfIndex, msToNextDay, todayUTC } from '../../src/app/rotation';
import { MUTATOR_IDS } from '../../src/sim/ids';
import { isMapRegistered } from '../../src/sim/map';

describe('date math', () => {
  it('indexes days from 2027-01-01 and back', () => {
    expect(dayIndex('2027-01-01')).toBe(0);
    expect(dayIndex('2026-12-31')).toBe(-1);
    expect(dayIndex('2028-03-01') - dayIndex('2028-02-28')).toBe(2);
    for (let i = -400; i < 1200; i += 13) expect(dayIndex(dayOfIndex(i))).toBe(i);
    expect(() => dayIndex('2027-02-29')).toThrow();
  });
  it('reads the UTC day of a timestamp and the time to the next one', () => {
    const t = Date.UTC(2027, 0, 1, 23, 59, 59);
    expect(todayUTC(t)).toBe('2027-01-01');
    expect(todayUTC(t + 1000)).toBe('2027-01-02');
    expect(msToNextDay(t)).toBe(1000);
  });
});

describe('dailyConfig (pinned: a published day never changes)', () => {
  it.each([
    ['2027-01-01', 0, -1147115207, ['richveins', 'fastforward']],
    // not yet published when MAPS2 added the 2027-01-05 epoch (six maps): same seed and mutators, map re-picked
    ['2027-03-15', 73, -1838756870, ['nobastion', 'budget'], 'glasspan'],
    ['2028-02-29', 424, 1003799913, ['swarm', 'overclock'], 'twinmaw'],
  ])('%s', (day, daily, seed, mutators, map = 'scar') => {
    expect(dailyConfig(day)).toEqual({ seed, map, length: 'skirmish', difficulty: 'veteran', mutators, perks: [], daily });
  });
  it('is the same for the same day and always valid', () => {
    for (let i = 0; i < 400; i++) {
      const day = dayOfIndex(i);
      const c = dailyConfig(day);
      expect(c).toEqual(dailyConfig(day));
      expect(isMapRegistered(c.map!)).toBe(true);
      expect(new Set(c.mutators).size).toBe(2);
      expect(c.mutators).not.toContain('glass');
      expect(c).toMatchObject({ difficulty: 'veteran', perks: [], daily: i });
    }
  });
  it('first epoch pool is every mutator but glass', () => {
    expect(DAILY_EPOCHS[0]!.mutatorPool).toEqual(MUTATOR_IDS.slice(0, 11).filter((m) => m !== 'glass'));
  });
});

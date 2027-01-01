import { describe, expect, it } from 'vitest';
import { dayOfIndex } from '../../src/app/rotation';
import type { DailyData } from '../../src/app/slices/daily';
import { HISTORY_DAYS, currentStreak, recordDaily } from '../../src/app/streak';

const fresh = (): DailyData => ({ history: {}, streak: 0, best: 0, lastScored: null, graceUsed: null });
const run = { score: 100, grade: 'C', code: 'x' };
const play = (d: DailyData, ...days: number[]) => days.map((i) => recordDaily(d, dayOfIndex(i), run));

describe('daily streak', () => {
  it('scores one attempt per day', () => {
    const d = fresh();
    expect(play(d, 0, 0)).toEqual([true, false]);
    recordDaily(d, dayOfIndex(0), { ...run, score: 999 });
    expect(d.history[dayOfIndex(0)]).toMatchObject({ score: 100, scored: true });
    expect(d.streak).toBe(1);
  });
  it('grows on consecutive days and resets after two missed', () => {
    const d = fresh();
    play(d, 0, 1, 2);
    expect(d.streak).toBe(3);
    play(d, 5);
    expect(d).toMatchObject({ streak: 1, best: 3 });
  });
  it('forgives one missed day, once per 7 days', () => {
    const d = fresh();
    play(d, 0, 2); // day 1 missed
    expect(d).toMatchObject({ streak: 2, graceUsed: dayOfIndex(1) });
    play(d, 3, 5); // day 4 missed, 3 days after the last grace
    expect(d.streak).toBe(1);
    const e = fresh();
    play(e, 0, 2, 3, 4, 5, 6, 7, 9); // day 8 missed, 7 days after day 1
    expect(e).toMatchObject({ streak: 8, graceUsed: dayOfIndex(8) });
  });
  it('treats an older day as practice', () => {
    const d = fresh();
    play(d, 5);
    expect(play(d, 4)).toEqual([false]);
    expect(d).toMatchObject({ streak: 1, lastScored: dayOfIndex(5) });
  });
  it('reports a dead streak as 0', () => {
    const d = fresh();
    play(d, 0, 1);
    expect(currentStreak(d, dayOfIndex(2))).toBe(2);
    expect(currentStreak(d, dayOfIndex(3))).toBe(2); // grace still open
    expect(currentStreak(d, dayOfIndex(4))).toBe(0);
    expect(currentStreak(fresh(), dayOfIndex(0))).toBe(0);
  });
  it('trims old history', () => {
    const d = fresh();
    play(d, 0, HISTORY_DAYS);
    expect(Object.keys(d.history)).toEqual([dayOfIndex(HISTORY_DAYS)]);
  });
});

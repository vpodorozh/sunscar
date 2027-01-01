// Daily streak rules (PHASE2 §D.2). Pure: days are passed in. One scored attempt per day; consecutive scored days
// add 1; one missed day keeps the streak, at most once per 7 days. `best` is the longest streak reached.
import { dayIndex, dayOfIndex } from './rotation';
import type { DailyData, DailyEntry } from './slices/daily';

export const GRACE_COOLDOWN_DAYS = 7;
/** Days of history kept in the profile. */
export const HISTORY_DAYS = 60;

function graceFree(d: DailyData, missed: number): boolean {
  return d.graceUsed === null || missed - dayIndex(d.graceUsed) >= GRACE_COOLDOWN_DAYS;
}

/**
 * Record a finished daily run into `d` (mutates). Returns true when it was the day's scored attempt. A later attempt,
 * or a day older than the last scored one, is practice and never replaces a stored result.
 */
export function recordDaily(d: DailyData, day: string, result: Omit<DailyEntry, 'scored'>): boolean {
  const today = dayIndex(day);
  const gap = d.lastScored === null ? null : today - dayIndex(d.lastScored);
  const scored = !d.history[day]?.scored && (gap === null || gap > 0);
  if (!scored) {
    d.history[day] ??= { ...result, scored: false };
    return false;
  }
  if (gap === 1) d.streak += 1;
  else if (gap === 2 && graceFree(d, today - 1)) {
    d.streak += 1;
    d.graceUsed = dayOfIndex(today - 1);
  } else d.streak = 1;
  d.best = Math.max(d.best, d.streak);
  d.lastScored = day;
  d.history[day] = { ...result, scored: true };
  for (const k of Object.keys(d.history)) if (today - dayIndex(k) >= HISTORY_DAYS) delete d.history[k];
  return true;
}

/**
 * Integrity: forget anything recorded for a day after `today` (a forged or clock-skewed profile / `?daily=` link).
 * Mutates `d`; returns true when something was dropped. A future lastScored also voids the streak it claimed.
 */
export function dropFuture(d: DailyData, today: string): boolean {
  const t = dayIndex(today);
  let changed = false;
  for (const k of Object.keys(d.history)) if (dayIndex(k) > t) { delete d.history[k]; changed = true; }
  if (d.lastScored !== null && dayIndex(d.lastScored) > t) {
    const past = Object.keys(d.history).filter((k) => d.history[k]!.scored).sort();
    d.lastScored = past.length ? past[past.length - 1]! : null;
    d.streak = d.lastScored === null ? 0 : 1;
    changed = true;
  }
  if (d.graceUsed !== null && dayIndex(d.graceUsed) > t) { d.graceUsed = null; changed = true; }
  return changed;
}

/** The streak as it stands on `day`: 0 once it can no longer be continued (or when lastScored is after `day`). */
export function currentStreak(d: DailyData, day: string): number {
  if (d.lastScored === null) return 0;
  const today = dayIndex(day);
  const gap = today - dayIndex(d.lastScored);
  if (gap < 0) return 0;
  return gap <= 1 || (gap === 2 && graceFree(d, today - 1)) ? d.streak : 0;
}

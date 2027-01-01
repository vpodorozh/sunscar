// `daily` slice (OVERVIEW C-3) — OWNER P2-D (recording, streak rules, migrations). Readers: P2-C feats (streak feats).
import { sharedSlice } from './define';
import { sanitizeDaily } from './sanitize';

export interface DailyEntry {
  score: number;
  grade: string;
  /** true for the one scored attempt of that day; later attempts are practice. */
  scored: boolean;
  /** Run code (P2-D runCode.encode) of that day's config. */
  code: string;
}

export interface DailyData {
  /** Keyed by UTC day 'YYYY-MM-DD'. */
  history: Record<string, DailyEntry>;
  streak: number;
  best: number;
  /** Last day with a scored attempt, or null. */
  lastScored: string | null;
  /** Day the one-day grace was last used (once per 7 days), or null. */
  graceUsed: string | null;
}

export const DAILY_VERSION = 1;

export const dailySlice = sharedSlice<DailyData>({
  key: 'daily',
  version: DAILY_VERSION,
  defaults: () => ({ history: {}, streak: 0, best: 0, lastScored: null, graceUsed: null }),
  sanitize: (v) => sanitizeDaily(v),
});

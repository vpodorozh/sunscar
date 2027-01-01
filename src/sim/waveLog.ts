// Per-wave outcome log (GameStats.waveLog, roadmap 2.7 share grid). Written by waves.ts (start/clear), enemies.ts
// (leak), step.ts (boss death, defeat).
import type { GameState } from './types';

export const WAVE_CLEAN = 0;
export const WAVE_LEAKED = 1;
export const WAVE_BOSS = 2;
export const WAVE_FELL = 3;

/** Record an outcome for wave w; the worst (highest) code wins. Fills missing earlier entries with WAVE_CLEAN. */
export function logWave(s: GameState, w: number, code: number): void {
  if (w < 1) return;
  const log = s.stats.waveLog;
  while (log.length < w) log.push(WAVE_CLEAN);
  if (code > log[w - 1]!) log[w - 1] = code;
}


// Bot boon choice — RESERVED STUB (P3-0). P3-D owns this file.
// Called by botTick every step before the action interval gate. While `s.draft` is open, pick one option by a fixed
// priority list (data in sim/data/boons.ts) through the `chooseBoon` command. No randomness.
import type { GameState } from '../types';
import type { Bot } from './index';

export function botBoons(_bot: Bot, _s: GameState): void {
  // P3-D: if (s.draft) chooseBoon(s, pickBoon(s.draft.options, s));
}

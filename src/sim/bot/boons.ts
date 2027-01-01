// Bot boon choice (P3-D). Called by botTick every step before the action interval gate: while `s.draft` is open, take
// the offered boon with the lowest `bot` priority (data in sim/data/boons.ts; ties by offer order). No randomness.
import { chooseBoon } from '../commands';
import { BOONS, isBoonId } from '../data/boons';
import type { GameState } from '../types';
import type { Bot } from './index';
import { botCmd } from './exec';

/** The option the bot takes from `options` (pure). */
export function pickBoonFor(options: readonly string[]): string | null {
  let best: string | null = null;
  let bestP = Infinity;
  for (const id of options) {
    if (!isBoonId(id)) continue;
    const p = BOONS[id].bot;
    if (p < bestP) { best = id; bestP = p; }
  }
  return best ?? options[0] ?? null;
}

export function botBoons(bot: Bot, s: GameState): void {
  if (!s.draft) return;
  const id = pickBoonFor(s.draft.options);
  if (id !== null) botCmd(bot, s, { c: 'chooseBoon', id }, () => chooseBoon(s, id));
}

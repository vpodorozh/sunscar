// Kill combo counter and tiers (DESIGN §8.4).
import { COMBO_BONUS_PER_TIER, COMBO_CALLOUTS, COMBO_TIERS, COMBO_WINDOW } from './constants';
import { emit } from './events';
import type { GameState } from './types';

export function comboTier(count: number): number {
  let tier = 0;
  for (let i = 0; i < COMBO_TIERS.length; i++) if (count >= COMBO_TIERS[i]!) tier = i + 1;
  return tier;
}

export function comboBonus(bounty: number, tier: number): number {
  return Math.floor(bounty * COMBO_BONUS_PER_TIER * tier);
}

/** Register a kill; returns the tier that applies to this kill's bounty. */
export function registerKill(s: GameState): number {
  const c = s.combo;
  c.count = c.timer > 0 ? c.count + 1 : 1;
  c.timer = COMBO_WINDOW;
  if (c.count > c.best) c.best = c.count;
  const tier = comboTier(c.count);
  emit(s, { t: 'combo', count: c.count, tier, callout: COMBO_CALLOUTS[c.count] ?? null });
  return tier;
}

export function updateCombo(s: GameState, dt: number): void {
  if (s.combo.timer > 0) {
    s.combo.timer -= dt;
    if (s.combo.timer <= 0) {
      s.combo.timer = 0;
      s.combo.count = 0;
    }
  }
}

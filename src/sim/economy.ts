// Money flow, costs, refunds, bounties.
import { EARLY_CALL_PER_SECOND, SELL_REFUND, START_MONEY } from './constants';
import { ENEMIES } from './data/enemies';
import { TURRETS } from './data/turrets';
import { clearBonus } from './data/waves';
import { emit } from './events';
import type { GameState, Turret, TurretLevelStats, WaveDef } from './types';

/** Add (or remove, with negative delta) money and emit a `money` event. `earned` counts it in stats. */
export function addMoney(s: GameState, delta: number, earned = false): void {
  if (delta === 0) return;
  s.money += delta;
  if (earned) s.stats.earned += delta;
  emit(s, { t: 'money', delta, total: s.money });
}

/** Deduct if affordable. Returns false (and changes nothing) otherwise. */
export function trySpend(s: GameState, amount: number): boolean {
  if (amount > s.money) return false;
  addMoney(s, -amount);
  return true;
}

/** Cost of the next linear upgrade (1→2, 2→3). null at level 3 (branch needed) and at level 4. */
export function upgradeCost(t: Turret): number | null {
  if (t.level >= 3) return null;
  return (TURRETS[t.type].levels as TurretLevelStats[])[t.level]!.cost;
}

export function branchCost(t: Turret, branch: 'A' | 'B'): number {
  return TURRETS[t.type].branches[branch].cost;
}

export function sellValue(t: Turret): number {
  return Math.floor(SELL_REFUND * t.spent);
}

export function earlyCallBonus(remaining: number): number {
  return EARLY_CALL_PER_SECOND * Math.floor(Math.max(0, remaining));
}

export function waveBounty(def: WaveDef): number {
  let sum = 0;
  for (const g of def.groups) sum += g.count * ENEMIES[g.type].bounty;
  return sum;
}

/** 250 + Σ(bounty + clear bonus) of waves before `wave`. */
export function startMoneyForWave(wave: number, getDef: (w: number) => WaveDef): number {
  let m = START_MONEY;
  for (let w = 1; w < wave; w++) m += waveBounty(getDef(w)) + clearBonus(w);
  return m;
}

// Money flow, costs, refunds, bounties.
import { EARLY_CALL_PER_SECOND, START_MONEY } from './constants';
import { ENEMIES } from './data/enemies';
import { TURRETS } from './data/turrets';
import { clearBonus } from './data/waves';
import { emit } from './events';
import type { GameState, Turret, TurretLevelStats, TurretType, WaveDef } from './types';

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

/** round(base × m), skipping the multiply for identity so table integers pass through untouched. */
function scaled(base: number, m: number): number {
  return m === 1 ? base : Math.round(base * m);
}

/** Price of a new level-1 turret for this run. */
export function buildCost(s: GameState, type: TurretType): number {
  return scaled(TURRETS[type].levels[0].cost, s.mods.buildCostMult); // mods: buildCostMult
}

/** Cost of the next linear upgrade (1→2, 2→3). null at level 3 (branch needed) and at level 4. */
export function upgradeCost(s: GameState, t: Turret): number | null {
  if (t.level >= 3) return null;
  return scaled((TURRETS[t.type].levels as TurretLevelStats[])[t.level]!.cost, s.mods.upgradeCostMult); // mods: upgradeCostMult
}

export function branchCost(s: GameState, t: Turret, branch: 'A' | 'B'): number {
  return scaled(TURRETS[t.type].branches[branch].cost, s.mods.upgradeCostMult); // mods: upgradeCostMult
}

export function sellValue(s: GameState, t: Turret): number {
  return Math.floor(s.mods.sellRefund * t.spent); // mods: sellRefund
}

export function earlyCallBonus(s: GameState, remaining: number): number {
  return scaled(EARLY_CALL_PER_SECOND * Math.floor(Math.max(0, remaining)), s.mods.earlyCallMult); // mods: earlyCallMult
}

/** Kill bounty before the combo bonus. */
export function killBounty(s: GameState, base: number): number {
  return scaled(base, s.storm ? s.mods.bountyMult * s.mods.stormBountyMult : s.mods.bountyMult); // mods: bountyMult, stormBountyMult (P3-D)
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

// Run modifiers (OVERVIEW C-6, PHASE2 §A.3). buildMods(config) → RunMods, stored in GameState.mods at createGame.
// P2-A installs identity values and every hook site (grep `// mods:`); later packages fill ONLY the builders:
//   applyLength / applyDifficulty → sim/difficulty.ts (P2-B) · applyMutators / transformWave → sim/mutators.ts (P2-B)
//   applyPerks → sim/perks.ts (P2-C) · applyBoon (phase 3) → sim/boons.ts.
// Integer rule: every multiplied money / count value is rounded exactly once at its hook site (Math.round; sell
// refund keeps Math.floor), so identity multipliers reproduce phase-1 integers and the golden fixture stays identical.
import { FINAL_WAVE, SELL_REFUND, START_CORE } from './constants';
import { applyOpRule } from './data/operations';
import { applyDifficulty, applyLength } from './difficulty';
import { applyMission } from './mission';
import { applyMutators } from './mutators';
import { applyPerks } from './perks';
import type { GameConfig, GameState, RunMods } from './types';

export function identityMods(): RunMods {
  return {
    finalWave: FINAL_WAVE,
    enemyHpMult: 1,
    bossHpMult: 1,
    enemyCountMult: 1,
    enemyArmorAdd: 0,
    bountyMult: 1,
    startCore: START_CORE,
    startMoneyMult: 1,
    earlyCallMult: 1,
    nextWaveTimerMult: 1,
    stormAlways: false,
    extraBoss: false,
    airRaid: false,
    padLimit: null,
    cannonEnabled: true,
    overchargePermanent: false,
    abilityCdMult: 1,
    sellRefund: SELL_REFUND,
    cannonCdMult: 1, orbitalRadiusMult: 1, orbitalCdMult: 1, overchargeDurMult: 1,
    turretRangeMult: 1, upgradeCostMult: 1, buildCostMult: 1,
    scoreMult: 1,
    // P3-D Gauntlet boons (sim/boons.ts applyBoon)
    boons: {}, turretDmgMult: 1, typeDmgMult: {}, fireRateMult: 1, echoShots: {}, cannonDmgMult: 1, cannonChain: 0,
    orbitalDmgMult: 1, overchargeWave: false, stormBountyMult: 1, sellBlast: 0, clearBonusMult: 1,
  };
}

/** Pure and deterministic: same config → same mods. Order is fixed: length, difficulty, mutators, perks, rule, mission. */
export function buildMods(c: GameConfig): RunMods {
  const m = identityMods();
  applyLength(m, c.length);
  applyDifficulty(m, c.difficulty);
  applyMutators(m, c.mutators ?? []);
  if (c.difficulty !== 'scorched' && c.mission === undefined) applyPerks(m, c.perks ?? []); // mission: perks are off (CAMPAIGN §1.1)
  applyOpRule(m, c.rule);
  if (c.mission !== undefined) applyMission(m, c); // mission: finalWave = waves.length, then the mission's ops
  return m;
}

/** s.mods, or the config's mods for a state built before phase 2 (deserialize fills it; this is a belt). */
export function modsOf(s: GameState): RunMods {
  return s.mods ?? (s.mods = buildMods(s.config));
}

// Weekly Operation special rules (PHASE4 §P4-D). A rule is a named bundle of RunMods operations plus a score
// multiplier; only existing RunMods fields. PUBLISHED DATA: operations already played are rebuilt from these values,
// so never edit, reorder or remove a rule. New rules are appended and enter through a new OPERATION_EPOCHS entry.
import type { MutatorId, RunMods } from '../types';
import { applyOp, type ModOp } from './mutators';

export const OP_RULE_IDS = ['horde', 'biggun', 'stormfront', 'rush', 'titan', 'longshot', 'skyfire', 'lean'] as const;
export type OpRuleId = (typeof OP_RULE_IDS)[number];

export interface OpRuleDef {
  name: string;
  /** One-line effect text. */
  effect: string;
  ops: readonly ModOp[];
  scoreMult: number;
  /** Mutators that would cancel or double the rule; never paired with it. */
  excludes: readonly MutatorId[];
}

export const OP_RULES: Record<OpRuleId, OpRuleDef> = {
  horde: {
    name: 'HORDE', effect: '+50% enemies, -30% enemy HP', scoreMult: 1.15, excludes: ['swarm'],
    ops: [{ k: 'enemyCountMult', op: 'mul', v: 1.5 }, { k: 'enemyHpMult', op: 'mul', v: 0.7 }],
  },
  biggun: {
    name: 'BIG GUN', effect: 'Cannon damage x2, turret damage -15%', scoreMult: 1.1, excludes: ['nobastion'],
    ops: [{ k: 'cannonDmgMult', op: 'mul', v: 2 }, { k: 'turretDmgMult', op: 'mul', v: 0.85 }],
  },
  stormfront: {
    name: 'STORMFRONT', effect: 'Endless storm, storm bounty +50%', scoreMult: 1.15, excludes: ['blackout'],
    ops: [{ k: 'stormAlways', op: 'set', v: true }, { k: 'stormBountyMult', op: 'mul', v: 1.5 }],
  },
  rush: {
    name: 'NO BREATHER', effect: 'Wave timer -50%, early-call bonus x2', scoreMult: 1.15, excludes: ['fastforward'],
    ops: [{ k: 'nextWaveTimerMult', op: 'mul', v: 0.5 }, { k: 'earlyCallMult', op: 'mul', v: 2 }],
  },
  titan: {
    name: 'TITAN HUNT', effect: 'Boss HP +35%, kill bounty +10%', scoreMult: 1.15, excludes: ['twinworms'],
    ops: [{ k: 'bossHpMult', op: 'mul', v: 1.35 }, { k: 'bountyMult', op: 'mul', v: 1.1 }],
  },
  longshot: {
    name: 'LONG SHOT', effect: 'Turret range +25%, fire rate -15%', scoreMult: 1.05, excludes: [],
    ops: [{ k: 'turretRangeMult', op: 'mul', v: 1.25 }, { k: 'fireRateMult', op: 'mul', v: 0.85 }],
  },
  skyfire: {
    name: 'SKYFIRE', effect: 'Orbital cooldown -60%, no cannon', scoreMult: 1.2, excludes: ['nobastion', 'overclock'],
    ops: [{ k: 'orbitalCdMult', op: 'mul', v: 0.4 }, { k: 'cannonEnabled', op: 'set', v: false }],
  },
  lean: {
    name: 'LEAN START', effect: 'Starting Solite -30%, kill bounty +20%', scoreMult: 1.1, excludes: ['richveins', 'budget'],
    ops: [{ k: 'startMoneyMult', op: 'mul', v: 0.7 }, { k: 'bountyMult', op: 'mul', v: 1.2 }],
  },
};

/** No rule (or an unknown id from a forged config) leaves the mods untouched. */
export function applyOpRule(m: RunMods, id: OpRuleId | undefined): void {
  const rule = id !== undefined && (OP_RULE_IDS as readonly string[]).includes(id) ? OP_RULES[id] : null;
  if (!rule) return;
  for (const o of rule.ops) applyOp(m, o);
  m.scoreMult *= rule.scoreMult;
}

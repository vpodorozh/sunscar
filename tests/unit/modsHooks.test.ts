// P2-A hook sites: every RunMods field is read where PHASE2 §A.3 says. The builders are stubs until P2-B/P2-C, so
// this file injects mods through a mocked applyLength (createGame-time fields) or by writing s.mods (run-time fields).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cannonCooldown, orbitalCooldown, orbitalRadius, overchargeActive, overchargeCooldown, overchargeDuration,
} from '../../src/sim/abilities';
import * as cmd from '../../src/sim/commands';
import { EARLY_CALL_PER_SECOND, NEXT_WAVE_TIMER, SELL_REFUND, START_MONEY } from '../../src/sim/constants';
import { CANNON_LEVELS, ORBITAL, OVERCHARGE } from '../../src/sim/data/abilities';
import { ENEMIES } from '../../src/sim/data/enemies';
import { TURRETS } from '../../src/sim/data/turrets';
import { WAVES, clearBonus } from '../../src/sim/data/waves';
import { applyDamage } from '../../src/sim/damage';
import { branchCost, buildCost, earlyCallBonus, sellValue, startMoneyForWave, upgradeCost, waveBounty } from '../../src/sim/economy';
import { buildMods } from '../../src/sim/mods';
import { computeScore } from '../../src/sim/score';
import { createGame } from '../../src/sim/state';
import { processDeaths } from '../../src/sim/step';
import { effectiveRange } from '../../src/sim/turrets';
import { getWaveDef, startNextWave, updateSpawners, waveDefFor } from '../../src/sim/waves';
import { botTick, createBot } from '../../src/sim/bot';
import type { RunMods } from '../../src/sim/types';
import { addTurret, arena, run, spawnEnemy } from './helpers';

const h = vi.hoisted(() => ({ patch: {} as Record<string, unknown>, transformCalls: [] as number[], perkCalls: [] as unknown[] }));
vi.mock('../../src/sim/difficulty', () => ({
  applyLength: (m: Record<string, unknown>) => { Object.assign(m, h.patch); },
  applyDifficulty: () => {},
}));
vi.mock('../../src/sim/mutators', () => ({
  applyMutators: () => {},
  transformWave: (def: unknown, _s: unknown, w: number) => { h.transformCalls.push(w); return def; },
}));
vi.mock('../../src/sim/perks', () => ({
  applyPerks: (_m: unknown, perks: unknown) => { h.perkCalls.push(perks); },
}));

const withMods = (p: Partial<RunMods>) => { h.patch = p as Record<string, unknown>; };

beforeEach(() => { h.patch = {}; h.transformCalls.length = 0; h.perkCalls.length = 0; });

describe('createGame-time hooks', () => {
  it('startCore, startMoneyMult (rounded once; explicit startMoney untouched)', () => {
    withMods({ startCore: 7, startMoneyMult: 1.5 });
    const s = createGame({ seed: 1 });
    expect(s.coreHp).toBe(7);
    expect(s.money).toBe(Math.round(START_MONEY * 1.5));
    const w5 = createGame({ seed: 1, startWave: 5 });
    expect(w5.money).toBe(Math.round(startMoneyForWave(5, (w) => getWaveDef(1, w)) * 1.5));
    expect(createGame({ seed: 1, startMoney: 123 }).money).toBe(123);
  });

  it('finalWave: win check, endless flag, next-wave timer stops at the final wave', () => {
    withMods({ finalWave: 1 });
    expect(createGame({ seed: 1, startWave: 2 }).endless).toBe(true);
    const s = createGame({ seed: 1, god: true });
    cmd.startGame(s);
    run(s, 400);
    expect(s.phase).toBe('won');
    expect(s.wave).toBe(1);
  });

  it('perks are skipped on Scorched only', () => {
    buildMods({ seed: 1, difficulty: 'scorched', perks: ['veins'] });
    expect(h.perkCalls).toEqual([]);
    buildMods({ seed: 1, difficulty: 'veteran', perks: ['veins'] });
    buildMods({ seed: 1 });
    expect(h.perkCalls).toEqual([['veins'], []]);
  });
});

describe('run-time hooks (s.mods written directly)', () => {
  it('enemyHpMult scales HP and shield', () => {
    const s = arena();
    const a = spawnEnemy(s, 'shieldbearer', 'A');
    s.mods.enemyHpMult = 2;
    const b = spawnEnemy(s, 'shieldbearer', 'A');
    expect(b.maxHp).toBe(a.maxHp * 2);
    expect(b.maxShield).toBe(a.maxShield * 2);
  });

  it('bossHpMult (P3-F Skirmish) scales boss HP only', () => {
    const s = arena();
    const a = spawnEnemy(s, 'leviathan', 'A');
    const r = spawnEnemy(s, 'raider', 'A');
    s.mods.bossHpMult = 2;
    expect(spawnEnemy(s, 'leviathan', 'A').maxHp).toBe(a.maxHp * 2);
    expect(spawnEnemy(s, 'raider', 'A').maxHp).toBe(r.maxHp);
  });

  it('enemyCountMult: max(1, round(count × m)) per group; waves table untouched', () => {
    const s = arena();
    s.wave = 0;
    s.mods.enemyCountMult = 1.5;
    startNextWave(s);
    expect(s.spawners.map((sp) => sp.group.count)).toEqual(WAVES[0]!.groups.map((g) => Math.max(1, Math.round(g.count * 1.5))));
    expect(WAVES[0]!.groups[0]!.count).toBe(10);
    const t = arena();
    t.wave = 0;
    t.mods.enemyCountMult = 0.01;
    startNextWave(t);
    expect(t.spawners.every((sp) => sp.group.count === 1)).toBe(true);
  });

  it('enemyArmorAdd: ground non-boss only', () => {
    const s = arena();
    s.mods.enemyArmorAdd = 5;
    const raider = spawnEnemy(s, 'raider', 'A', 10);
    applyDamage(s, raider, 10, { src: 'pulse', turretId: -1 });
    expect(raider.maxHp - raider.hp).toBe(10 - 5);
    const fly = spawnEnemy(s, 'flitwing', 'N', 10);
    applyDamage(s, fly, 10, { src: 'pulse', turretId: -1 });
    expect(fly.maxHp - fly.hp).toBe(10);
    const boss = spawnEnemy(s, 'leviathan', 'A', 10, { burrowed: false });
    applyDamage(s, boss, 100, { src: 'pulse', turretId: -1 });
    expect(boss.maxHp - boss.hp).toBe(100 - ENEMIES.leviathan.armor);
  });

  it('bountyMult: rounded base before the combo bonus', () => {
    const s = arena();
    s.mods.bountyMult = 1.5;
    const e = spawnEnemy(s, 'raider', 'A', 10);
    e.hp = 0;
    const m = s.money;
    processDeaths(s);
    expect(s.money - m).toBe(Math.round(ENEMIES.raider.bounty * 1.5));
  });

  it('economy: build / upgrade / branch costs, sell refund, early call', () => {
    const s = arena();
    Object.assign(s.mods, { buildCostMult: 0.97, upgradeCostMult: 0.96, sellRefund: 0.5, earlyCallMult: 1.05 });
    expect(buildCost(s, 'mortar')).toBe(Math.round(TURRETS.mortar.levels[0].cost * 0.97));
    const m = s.money;
    expect(cmd.placeTurret(s, 3, 'mortar').ok).toBe(true);
    expect(m - s.money).toBe(buildCost(s, 'mortar'));
    const t = s.turrets[0]!;
    expect(upgradeCost(s, t)).toBe(Math.round(TURRETS.mortar.levels[1].cost * 0.96));
    t.level = 3;
    expect(branchCost(s, t, 'B')).toBe(Math.round(TURRETS.mortar.branches.B.cost * 0.96));
    expect(sellValue(s, t)).toBe(Math.floor(0.5 * t.spent));
    expect(earlyCallBonus(s, 10.5)).toBe(Math.round(EARLY_CALL_PER_SECOND * 10 * 1.05));
  });

  it('nextWaveTimerMult and stormAlways', () => {
    const s = arena();
    s.wave = 0;
    Object.assign(s.mods, { nextWaveTimerMult: 0.5, stormAlways: true });
    startNextWave(s);
    expect(s.storm).toBe(true);
    for (let i = 0; i < 60 * 60 && s.countdown < 0; i++) updateSpawners(s, 1 / 60);
    expect(s.countdown).toBe(NEXT_WAVE_TIMER * 0.5);
  });

  it('padLimit → limit; cannonEnabled false → disabled', () => {
    const s = arena();
    s.mods.padLimit = 1;
    expect(cmd.placeTurret(s, 3, 'pulse').ok).toBe(true);
    expect(cmd.placeTurret(s, 4, 'pulse')).toEqual({ ok: false, reason: 'limit' });
    s.mods.cannonEnabled = false;
    expect(cmd.fireCannon(s, 0, 0)).toEqual({ ok: false, reason: 'disabled' });
    expect(cmd.upgradeCannon(s)).toEqual({ ok: false, reason: 'disabled' });
  });

  it('ability multipliers', () => {
    const s = arena();
    Object.assign(s.mods, { abilityCdMult: 2, cannonCdMult: 0.95, orbitalCdMult: 0.95, orbitalRadiusMult: 1.05, overchargeDurMult: 1.05 });
    expect(cannonCooldown(s)).toBeCloseTo(CANNON_LEVELS[0]!.cooldown * 0.95 * 2, 12);
    expect(orbitalCooldown(s)).toBeCloseTo(ORBITAL.cooldown * 0.95 * 2, 12);
    expect(orbitalRadius(s)).toBeCloseTo(ORBITAL.radius * 1.05, 12);
    expect(overchargeCooldown(s)).toBe(OVERCHARGE.cooldown * 2);
    expect(overchargeDuration(s)).toBeCloseTo(OVERCHARGE.duration * 1.05, 12);
    cmd.fireCannon(s, 0, 0);
    expect(s.abilities.cannon.cd).toBe(cannonCooldown(s));
    cmd.castOrbital(s, 0, 0);
    expect(s.abilities.orbital.cd).toBe(orbitalCooldown(s));
    cmd.castOvercharge(s);
    expect(s.abilities.overcharge).toEqual({ cd: overchargeCooldown(s), activeT: overchargeDuration(s) });
    const p = arena();
    expect(overchargeActive(p)).toBe(false);
    p.mods.overchargePermanent = true;
    expect(overchargeActive(p)).toBe(true);
  });

  it('turretRangeMult and scoreMult', () => {
    const s = arena();
    const t = addTurret(s, 3, 'pulse');
    const r = effectiveRange(s, t);
    s.mods.turretRangeMult = 1.03;
    expect(effectiveRange(s, t)).toBeCloseTo(r * 1.03, 12);
    const base = computeScore(s).score;
    s.stats.wavesCleared = 3;
    const three = computeScore(s).score;
    s.mods.scoreMult = 1.6;
    expect(computeScore(s).score).toBe(Math.round(three * 1.6));
    expect(base).toBeLessThan(three);
  });

  it('transformWave runs for started waves, bot boss checks and previews (waveDefFor)', () => {
    const s = createGame({ seed: 2 });
    waveDefFor(s, 7);
    expect(h.transformCalls).toEqual([7]);
    const bot = createBot();
    for (let i = 0; i < 60 * 30; i++) botTick(bot, s), run(s, 1 / 60);
    expect(h.transformCalls).toContain(1); // startNextWave(1)
    expect(h.transformCalls).toContain(2); // bot looks ahead at wave 2
    expect(waveBounty(waveDefFor(s, 3)) + clearBonus(3)).toBeGreaterThan(0);
  });
});

describe('identity', () => {
  it('SELL_REFUND and table costs pass through untouched', () => {
    const s = arena();
    expect(s.mods.sellRefund).toBe(SELL_REFUND);
    expect(buildCost(s, 'lance')).toBe(TURRETS.lance.levels[0].cost);
  });
});

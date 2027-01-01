import { describe, expect, it } from 'vitest';
import { LANES } from '../../src/sim/data/map';
import * as cmd from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { createBot, botTick, cannonTarget, densestCluster, BOT_BUILD_ORDER, BOT_INTERVAL } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { toSnapshot } from '../../src/sim/snapshot';
import { drainEvents, type GameEvent } from '../../src/sim/events';
import type { GameState } from '../../src/sim/types';
import { arena, runBot, spawnEnemy } from './helpers';

/** 120 s scripted game touching every command and most systems. */
function* script(seed: number): Generator<void, { s: GameState; events: GameEvent[] }> {
  const s = createGame({ seed, startMoney: 6000, god: true, startWave: 7 });
  cmd.startGame(s);
  const events: GameEvent[] = [];
  const types = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'] as const;
  [17, 14, 7, 21, 20, 13].forEach((p, i) => cmd.placeTurret(s, p, types[i]!));
  for (let i = 0; i < 120 * 60; i++) {
    if (i === 60) cmd.callNextWave(s);
    if (i % 600 === 300) {
      for (const t of s.turrets) {
        if (t.level === 3) cmd.chooseBranch(s, t.id, t.id % 2 ? 'A' : 'B');
        else cmd.upgradeTurret(s, t.id);
      }
    }
    if (i % 300 === 0) cmd.fireCannon(s, 8, 0);
    if (i % 1200 === 900) { cmd.castOrbital(s, 22, 7); cmd.castOvercharge(s); }
    if (i === 3000) cmd.sellTurret(s, s.turrets[0]!.id);
    if (i % 900 === 899) cmd.callNextWave(s);
    step(s, FIXED_DT);
    events.push(...drainEvents(s));
    if (i % 60 === 0) yield;
  }
  return { s, events };
}

function finish<T>(g: Generator<void, T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

describe('determinism', () => {
  const a = finish(script(5));

  it('same seed + same commands -> identical full state, events and rng', () => {
    const b = finish(script(5));
    expect(b.s.rngState).toBe(a.s.rngState);
    expect(toSnapshot(b.s)).toEqual(toSnapshot(a.s));
    expect(b.s).toEqual(a.s);
    expect(b.events).toEqual(a.events);
    expect(a.s.stats.kills).toBeGreaterThan(20);
  });

  it('interleaving two games does not cross-contaminate', () => {
    const x = script(5);
    const y = script(9);
    let rx = x.next();
    let ry = y.next();
    while (!rx.done || !ry.done) {
      if (!rx.done) rx = x.next();
      if (!ry.done) ry = y.next();
    }
    expect((rx.value as { s: GameState }).s).toEqual(a.s);
  });

  it('snapshot is JSON-safe and detached from state', () => {
    const snap = toSnapshot(a.s, { paused: true, speed: 4 });
    expect(JSON.parse(JSON.stringify(snap))).toStrictEqual(snap);
    expect(snap).toMatchObject({ paused: true, speed: 4, seed: 5 });
    expect(snap.enemiesAlive).toBe(a.s.enemies.filter((e) => e.hp > 0).length);
    expect(snap.turrets).toHaveLength(a.s.turrets.length);
    expect(snap.pads).toHaveLength(a.s.pads.length);
    const money = a.s.money;
    snap.stats.kills = -1;
    snap.pads[0]!.turretId = 12345;
    snap.money = money + 1;
    expect(a.s.stats.kills).toBeGreaterThan(0);
    expect(a.s.pads[0]!.turretId).not.toBe(12345);
  });

  it('snapshot reports stunned and overcharge flags', () => {
    const s = arena();
    cmd.placeTurret(s, 0, 'pulse');
    s.turrets[0]!.stunT = 1;
    cmd.castOvercharge(s);
    const snap = toSnapshot(s);
    expect(snap.turrets[0]!.stunned).toBe(true);
    expect(snap.abilities.overcharge.active).toBe(true);
  });
});

describe('bot', () => {
  it('starts the game, follows the build order, acts at most once per interval', () => {
    const s = createGame({ seed: 1 });
    const bot = createBot({ callEarly: false });
    botTick(bot, s);
    expect(s.phase).toBe('countdown');
    expect(s.turrets.map((t) => [t.padId, t.type])).toEqual([BOT_BUILD_ORDER[0]]);
    const n = s.events.length;
    botTick(bot, s);
    expect(s.events).toHaveLength(n);
    expect(bot.nextAt).toBeCloseTo(s.time + BOT_INTERVAL);
    expect(new Set(BOT_BUILD_ORDER.map(([p]) => p)).size).toBe(s.pads.length);
  });

  it('densestCluster picks the enemy with the most neighbours, ignoring burrowed', () => {
    const s = arena();
    spawnEnemy(s, 'raider', 'A', 0);
    for (const d of [60, 61, 62]) spawnEnemy(s, 'raider', 'A', d);
    for (let i = 0; i < 5; i++) spawnEnemy(s, 'leviathan', 'B', 20);
    expect(densestCluster(s)).toMatchObject({ n: 3 });
    expect(densestCluster(arena())).toBeNull();
  });

  it('a build-only bot never upgrades', () => {
    const s = runBot({ seed: 2 }, 200, { upgrades: false });
    expect(s.turrets.length).toBeGreaterThan(0);
    expect(s.turrets.every((t) => t.level === 1)).toBe(true);
  });

  for (const seed of [1, 2, 3]) {
    it(`invariants hold over 180 s of bot play, seed ${seed}`, () => {
      const s = createGame({ seed });
      const bot = createBot();
      const problems: string[] = [];
      for (let i = 0; i < 180 * 60 && s.phase !== 'lost'; i++) {
        botTick(bot, s);
        step(s, FIXED_DT);
        s.events.length = 0;
        if (i % 10) continue;
        const ids = new Set<number>();
        for (const x of [...s.enemies, ...s.turrets, ...s.projectiles]) {
          if (ids.has(x.id)) problems.push(`duplicate id ${x.id}`);
          ids.add(x.id);
        }
        for (const e of s.enemies) {
          if (![e.x, e.z, e.dist, e.hp, e.shield].every(Number.isFinite)) problems.push(`NaN on ${e.id}`);
          if (e.dist < 0 || e.dist > LANES[e.lane].length) problems.push(`dist ${e.dist}`);
          if (e.hp > e.maxHp || e.shield > e.maxShield + 1e-9 || e.shield < 0) problems.push(`hp/shield ${e.id}`);
        }
        if (s.money < 0 || s.coreHp < 0) problems.push('negative');
        for (const p of s.pads) if (p.turretId !== null && !s.turrets.some((t) => t.id === p.turretId && t.padId === p.id)) problems.push(`pad ${p.id}`);
      }
      expect(problems.slice(0, 5)).toEqual([]);
    });
  }

  it('bot: no early call into a boss wave or while a boss is alive', () => {
    const s = arena();
    const bot = createBot({ build: false, upgrades: false, cannon: false, orbital: false, overcharge: false });
    const tick = () => { bot.nextAt = 0; botTick(bot, s); };
    s.wave = 8; s.countdown = 10;
    tick();
    expect(s.wave).toBe(9); // wave 9 is not a boss wave
    s.countdown = 10;
    tick();
    expect(s.wave).toBe(9); // wave 10 is
    s.wave = 10; s.countdown = 10;
    const boss = spawnEnemy(s, 'leviathan', 'A', 40);
    tick();
    expect(s.wave).toBe(10);
    boss.hp = 0;
    tick();
    expect(s.wave).toBe(11);
  });

  it('bot: cannon prefers a surfaced boss, else the enemy nearest the gate', () => {
    const s = arena();
    const far = spawnEnemy(s, 'raider', 'A', 20);
    const near = spawnEnemy(s, 'raider', 'A', 150);
    const boss = spawnEnemy(s, 'leviathan', 'A', 40, { burrowed: false });
    expect(cannonTarget(s)).toBe(boss);
    boss.burrowed = true;
    expect(cannonTarget(s)).toBe(near);
    expect(far.id).toBeLessThan(near.id);
    botTick(createBot({ build: false, upgrades: false, callEarly: false }), s);
    expect(s.projectiles.some((p) => p.kind === 'cannon')).toBe(true);
    expect(s.abilities.cannon.cd).toBeGreaterThan(0);
  });
});

// P3-B: Rail Driver (line pierce, Skewer, Shockline strip) and Mine Layer (idle seeding, cap, chain, Tremor Charge).
import { describe, expect, it } from 'vitest';
import * as cmd from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { TURRETS, TURRET_TYPES } from '../../src/sim/data/turrets';
import { MINE, MINE_ARM_TIME, MINE_CHAIN_FUSE } from '../../src/sim/data/turrets/mine';
import { RAIL, RAIL_STRIP_TICK } from '../../src/sim/data/turrets/rail';
import { autoPlan } from '../../src/sim/bot';
import { drainEvents, type GameEvent } from '../../src/sim/events';
import { mineSpots, minesOf } from '../../src/sim/kinds/turrets/mine';
import { pointAt } from '../../src/sim/path';
import { spawnProjectile, updateProjectiles } from '../../src/sim/projectiles';
import { deserialize, serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { turretStats } from '../../src/sim/turrets';
import type { GameState, Projectile, Turret } from '../../src/sim/types';
import { LANES, SCAR, addTurret, arena, combat, dummy, ofType, originTurret, spawnEnemy } from './helpers';

const hpLost = (e: { maxHp: number; hp: number }) => e.maxHp - e.hp;

describe('Rail Driver', () => {
  it('is available, hotkey 7, ground-only line turret with two branches', () => {
    expect(TURRET_TYPES).toContain('rail');
    expect(RAIL.hotkey).toBe(7);
    expect(RAIL.canHitAir).toBe(false);
    expect(RAIL.botRole).toBe('line');
    expect(RAIL.branchNames).toEqual({ A: 'Skewer', B: 'Shockline' });
    expect(RAIL.branches.A.pierce!).toBeGreaterThan(RAIL.levels[2].pierce!);
    expect(RAIL.branches.A.armorPierce).toBe(1);
    expect(RAIL.branches.B.strip?.duration).toBe(3);
  });

  it('pierces only ground enemies on the line, nearest first, out to full range', () => {
    const s = arena();
    const t = originTurret(s, 'rail');
    const target = dummy(s, 10, 0);
    const behind = dummy(s, 25, 0.8);
    const beyond = dummy(s, 40, 0); // past range 30
    const off = dummy(s, 12, 4); // off the line
    const flyer = dummy(s, 15, 0, 'flitwing');
    const ev = combat(s, 1);
    const fire = ofType(ev, 'fire');
    expect(fire).toHaveLength(1);
    expect(fire[0]!.targetIds).toEqual([target.id, behind.id]);
    expect(Math.hypot(fire[0]!.tx - t.x, fire[0]!.tz - t.z)).toBeCloseTo(RAIL.levels[0].range, 5);
    expect(hpLost(target)).toBeGreaterThan(0);
    expect(hpLost(behind)).toBe(hpLost(target));
    for (const e of [beyond, off, flyer]) expect(hpLost(e)).toBe(0);
  });

  it('caps the pierce count; Skewer pierces more and ignores armour', () => {
    const s = arena();
    originTurret(s, 'rail');
    const line = Array.from({ length: 10 }, (_, i) => dummy(s, 4 + i * 2.5, 0, 'crawler'));
    combat(s, 1);
    const hit = line.filter((e) => hpLost(e) > 0);
    expect(hit).toEqual(line.slice(0, RAIL.levels[0].pierce!));

    const s2 = arena();
    originTurret(s2, 'rail', 4, 'A');
    const line2 = Array.from({ length: 10 }, (_, i) => dummy(s2, 4 + i * 2.5, 0, 'crawler'));
    combat(s2, 1);
    expect(line2.every((e) => hpLost(e) > 0)).toBe(true);
    // armorPierce 1: the full damage lands on an armoured crawler
    expect(hpLost(line2[0]!)).toBeCloseTo(RAIL.branches.A.damage, 5);
  });

  it('Shockline leaves a burning strip that ticks DoT along the line and expires after its duration', () => {
    const s = arena();
    const t = originTurret(s, 'rail', 4, 'B');
    const st = turretStats(t);
    dummy(s, 10, 0);
    combat(s, 1);
    const strips = s.projectiles.filter((p) => p.kind === 'rail');
    expect(strips).toHaveLength(1);
    // an enemy that walks onto the strip after the shot burns; one beside it does not
    const walker = dummy(s, 18, 0.5);
    const clear = dummy(s, 18, 6);
    t.stunT = 1e9; // no second shot
    const ticks = Math.round(1 / RAIL_STRIP_TICK);
    for (let i = 0; i < 60; i++) { updateProjectiles(s, FIXED_DT); drainEvents(s); }
    expect(hpLost(walker)).toBeCloseTo(st.strip!.dps * RAIL_STRIP_TICK * ticks, 3);
    expect(hpLost(clear)).toBe(0);
    const explode: GameEvent[] = [];
    for (let i = 0; i < 2.1 * 60; i++) { updateProjectiles(s, FIXED_DT); explode.push(...drainEvents(s)); }
    expect(s.projectiles.filter((p) => p.kind === 'rail')).toHaveLength(0);
    expect(ofType(explode, 'explode').map((e) => e.kind)).toEqual(['rail']);
    expect(hpLost(walker)).toBeCloseTo(st.strip!.dps * st.strip!.duration, 1);
  });
});

/** The Scar pad whose Mine Layer covers the most ground-lane samples. */
function bestMinePad(s: GameState): number {
  let best = 0;
  let bestN = -1;
  s.pads.forEach((p, i) => {
    const n = mineSpots(s, p.x, p.z, MINE.levels[0].range).length;
    if (n > bestN) { best = i; bestN = n; }
  });
  return best;
}

/** An armed mine of turret `t` at (x, z). */
function plantMine(s: GameState, t: Turret, x: number, z: number): Projectile {
  const p = spawnProjectile(s, 'mine', t.id, x, z, x, z, -1, MINE_ARM_TIME, 0, turretStats(t));
  p.t = MINE_ARM_TIME;
  p.data = { fuse: 0, chain: 0 };
  return p;
}

describe('Mine Layer', () => {
  it('is available, hotkey 8, area role, Cluster Field / Tremor Charge', () => {
    expect(TURRET_TYPES).toContain('mine');
    expect(MINE.hotkey).toBe(8);
    expect(MINE.botRole).toBe('area');
    expect(MINE.branchNames).toEqual({ A: 'Cluster Field', B: 'Tremor Charge' });
    expect(MINE.branches.A.mines!.cap).toBeGreaterThan(MINE.levels[2].mines!.cap);
    expect(MINE.branches.A.damage).toBeLessThan(MINE.levels[2].damage);
    expect(MINE.branches.B.tremorRadius).toBeGreaterThan(0);
  });

  it('seeds only after idleDelay without a target, on lane points in range, up to the cap', () => {
    const s = arena();
    const pad = bestMinePad(s);
    const t = addTurret(s, pad, 'mine');
    const mc = MINE.levels[0].mines!;
    // a ground enemy in range keeps it busy: no mines
    const spot = mineSpots(s, t.x, t.z, MINE.levels[0].range)[0]!;
    const q = pointAt(LANES[SCAR.groundLanes[spot.lane]!], spot.d);
    const busy = dummy(s, q.x, q.z);
    let ev = combat(s, 3 * 60);
    expect(ofType(ev, 'mineSeed')).toHaveLength(0);
    expect(minesOf(s, t.id)).toBe(0);
    // quiet: the first mine after idleDelay + seedInterval
    s.enemies.splice(s.enemies.indexOf(busy), 1);
    ev = combat(s, Math.ceil((mc.idleDelay + mc.seedInterval) * 60) + 2);
    expect(ofType(ev, 'mineSeed')).toHaveLength(1);
    ev.push(...combat(s, 20 * 60));
    const seeds = ofType(ev, 'mineSeed');
    expect(seeds).toHaveLength(mc.cap);
    expect(minesOf(s, t.id)).toBe(mc.cap);
    const lat = SCAR.laneWidth * 0.3 + 1e-6;
    for (const m of s.projectiles) {
      expect(m.kind).toBe('mine');
      expect(Math.hypot(m.tx - t.x, m.tz - t.z)).toBeLessThanOrEqual(MINE.levels[0].range + lat);
      expect(m.x).toBe(m.tx); // armed and stationary
      expect(m.z).toBe(m.tz);
    }
    expect(seeds.map((e) => e.id)).toEqual(s.projectiles.map((p) => p.id));
  });

  it('a mine in flight is not armed; an armed mine detonates on contact with splash damage', () => {
    const s = arena();
    const t = originTurret(s, 'mine');
    t.stunT = 1e9; // no seeding
    const m = spawnProjectile(s, 'mine', t.id, 0, 0, 20, 0, -1, MINE_ARM_TIME, 0, turretStats(t));
    const e = dummy(s, 20, 0);
    updateProjectiles(s, FIXED_DT);
    expect(s.projectiles).toContain(m);
    let ev: GameEvent[] = [];
    for (let i = 0; i < MINE_ARM_TIME * 60 + 2; i++) { updateProjectiles(s, FIXED_DT); ev.push(...drainEvents(s)); }
    expect(s.projectiles).not.toContain(m);
    const ex = ofType(ev, 'explode');
    expect(ex).toHaveLength(1);
    expect(ex[0]!.kind).toBe('mine');
    expect(ex[0]!.r).toBe(MINE.levels[0].splash);
    expect(hpLost(e)).toBeCloseTo(MINE.levels[0].damage, 5);
    ev = [];
  });

  it('chain: a blast sets off armed mines within chainRadius a beat later with the chain bonus', () => {
    const s = arena();
    const t = originTurret(s, 'mine');
    t.stunT = 1e9;
    const mc = MINE.levels[0].mines!;
    const a = plantMine(s, t, 20, 0);
    const b = plantMine(s, t, 20 + mc.chainRadius - 0.5, 0);
    const c = plantMine(s, t, 20 + mc.chainRadius * 2 - 1, 0); // within b's radius, not a's
    const far = plantMine(s, t, -30, 0);
    dummy(s, 20, 0); // trips a
    const vb = dummy(s, b.tx, 2.6); // outside a's and c's splash and b's trigger, inside b's splash
    const ev: GameEvent[] = [];
    updateProjectiles(s, FIXED_DT);
    ev.push(...drainEvents(s));
    expect(ofType(ev, 'explode')).toHaveLength(1);
    expect(s.projectiles).not.toContain(a);
    expect(b.data!.chain).toBe(1);
    expect(b.data!.fuse).toBeCloseTo(MINE_CHAIN_FUSE, 9);
    for (let i = 0; i < 30; i++) { updateProjectiles(s, FIXED_DT); ev.push(...drainEvents(s)); }
    expect(ofType(ev, 'explode')).toHaveLength(3);
    expect(s.projectiles).toEqual([far]);
    expect(c.data!.chain).toBe(2);
    // b's blast: damage × (1 + chainBonus), with splash falloff for vb's distance
    const d = 2.6;
    const r = MINE.levels[0].splash!;
    const f = d <= r * 0.5 ? 1 : 1 - 0.5 * ((d - r * 0.5) / (r - r * 0.5));
    expect(hpLost(vb)).toBeCloseTo(MINE.levels[0].damage * (1 + mc.chainBonus) * f, 3);
  });

  it('Tremor Charge: a burrowed boss trips it, the blast forces it to surface and hurts it; plain mines ignore it', () => {
    const s = arena();
    const lev = spawnEnemy(s, 'leviathan', 'A', 60);
    expect(lev.burrowed).toBe(true);
    const plain = originTurret(s, 'mine', 1, null, { x: -200, z: -200 });
    plain.stunT = 1e9;
    plantMine(s, plain, lev.x, lev.z);
    updateProjectiles(s, FIXED_DT);
    expect(ofType(drainEvents(s), 'explode')).toHaveLength(0);
    expect(lev.burrowed).toBe(true);

    s.projectiles.length = 0;
    const tremor = addTurret(s, 1, 'mine', 4, 'B', { x: -210, z: -200 });
    tremor.stunT = 1e9;
    plantMine(s, tremor, lev.x + 1, lev.z);
    updateProjectiles(s, FIXED_DT);
    const ev = drainEvents(s);
    expect(ofType(ev, 'bossSurface')).toHaveLength(1);
    expect(ofType(ev, 'explode')).toHaveLength(1);
    expect(lev.burrowed).toBe(false);
    expect(lev.hp).toBeLessThan(lev.maxHp);
  });

  it('selling the layer sets off its mines', () => {
    const s = arena();
    const pad = bestMinePad(s);
    cmd.placeTurret(s, pad, 'mine');
    const t = s.turrets[0]!;
    combat(s, 6 * 60);
    expect(minesOf(s, t.id)).toBeGreaterThan(0);
    cmd.sellTurret(s, t.id);
    const ev = combat(s, MINE_ARM_TIME * 60 + 2);
    expect(minesOf(s, t.id)).toBe(0);
    expect(ofType(ev, 'explode').every((e) => e.kind === 'mine')).toBe(true);
  });
});

describe('P3-B: bot, determinism, serialisation', () => {
  it('autoPlan uses both new turrets when available', () => {
    const plan = autoPlan('scar');
    const types = new Set(plan.map(([, t]) => t));
    expect(types.has('rail')).toBe(true);
    expect(types.has('mine')).toBe(true);
    for (const [, ty] of plan) expect(TURRETS[ty].available).toBe(true);
  });

  /** 100 s scripted run with both turrets on every branch, upgrades and a sell. */
  function scripted(seed: number): { s: GameState; trace: string[] } {
    const s = createGame({ seed, startMoney: 20_000, god: true, startWave: 5 });
    cmd.startGame(s);
    const pads = [17, 14, 7, 21, 20, 13, 3, 9];
    const types = ['rail', 'mine', 'rail', 'mine', 'pulse', 'mortar', 'rail', 'mine'] as const;
    pads.forEach((p, i) => cmd.placeTurret(s, p, types[i]!));
    const trace: string[] = [];
    for (let i = 0; i < 100 * 60; i++) {
      if (i === 60) cmd.callNextWave(s);
      if (i % 600 === 300) {
        for (const t of s.turrets) {
          if (t.level === 3) cmd.chooseBranch(s, t.id, t.id % 2 ? 'A' : 'B');
          else cmd.upgradeTurret(s, t.id);
        }
      }
      if (i === 4000) cmd.sellTurret(s, s.turrets[1]!.id);
      if (i % 900 === 899) cmd.callNextWave(s);
      step(s, FIXED_DT);
      const ev = drainEvents(s);
      if (i % 120 === 0) trace.push(`${s.tick}:${s.rngState}:${s.enemies.length}:${s.projectiles.length}:${ev.length}`);
    }
    return { s, trace };
  }

  it('same seed → identical runs with rail + mine; the run really used them', () => {
    const a = scripted(7);
    const b = scripted(7);
    expect(a.trace).toEqual(b.trace);
    expect(serialize(a.s)).toBe(serialize(b.s));
    expect(a.s.stats.kills).toBeGreaterThan(0);
  });

  it('round-trips mid-run with live mines and strips, then replays identically', () => {
    const s = createGame({ seed: 3, startMoney: 20_000, god: true, startWave: 4 });
    cmd.startGame(s);
    [17, 14, 7, 21].forEach((p, i) => cmd.placeTurret(s, p, i % 2 ? 'mine' : 'rail'));
    for (const t of s.turrets) { cmd.upgradeTurret(s, t.id); cmd.upgradeTurret(s, t.id); cmd.chooseBranch(s, t.id, 'B'); }
    let sawMine = false;
    for (let i = 0; i < 40 * 60; i++) {
      step(s, FIXED_DT);
      drainEvents(s);
      if (s.projectiles.some((p) => p.kind === 'mine')) sawMine = true;
      if (i === 300) cmd.callNextWave(s);
    }
    expect(sawMine).toBe(true);
    const copy = deserialize(serialize(s))!;
    expect(copy).not.toBeNull();
    for (let i = 0; i < 20 * 60; i++) { step(s, FIXED_DT); drainEvents(s); step(copy, FIXED_DT); drainEvents(copy); }
    expect(serialize(copy)).toBe(serialize(s));
  });
});

// Fortress Works sim (docs/tech/FORTRESS.md §9 unit 1–10). Numbers come from FORT (no balance literals here).
import { describe, expect, it } from 'vitest';
import { FORT, FORT_TRACKS } from '../../src/sim/data/fortress';
import { CANNON_LEVELS } from '../../src/sim/data/abilities';
import { ENEMIES } from '../../src/sim/data/enemies';
import { cannonStats } from '../../src/sim/abilities';
import { applyBoon } from '../../src/sim/boons';
import { botTick, createBot } from '../../src/sim/bot';
import { saturated } from '../../src/sim/bot/fort';
import { fireFlash, forge, forgePrice, fortify, fortRank, curve, gunDamage, platingCap, tierCost, updateFortress } from '../../src/sim/fortress';
import { mapOf } from '../../src/sim/map';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, runReplay, validateCommand, verifyReplay, type LoggedCommand, type Replay } from '../../src/sim/replay';
import { deserialize, serialize } from '../../src/sim/serialize';
import { toSnapshot } from '../../src/sim/snapshot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { packReplay, unpackReplay } from '../../src/app/replayCode';
import type { GameState } from '../../src/sim/types';
import { arena, ofType, runBot, spawnEnemy, stepN } from './helpers';
import { drainEvents } from '../../src/sim/events';
import { laneOf } from '../../src/sim/map';

/** Arena with `n` Oasite held (forged with free money). */
function withOasite(n: number, seed = 1): GameState {
  const s = arena(seed);
  s.money = 1e9;
  for (let i = 0; i < n; i++) expect(forge(s).ok).toBe(true);
  drainEvents(s);
  return s;
}

describe('fortress: prices and curves', () => {
  it('forge price follows base × growth^forged', () => {
    const s = arena();
    expect(forgePrice(s)).toBe(FORT.forge.base);
    s.money = 1e9;
    for (const n of [4, 9, 19, 59]) {
      while ((s.fort?.forged ?? 0) < n) forge(s);
      expect(forgePrice(s)).toBe(Math.round(FORT.forge.base * FORT.forge.growth ** n));
    }
  });
  it('tier cost and curve', () => {
    expect([0, 1, 2, 3, 5, 6].map(tierCost)).toEqual([1, 1, 1, 2, 2, 3]);
    expect(curve(FORT.array, 0)).toBe(1);
    expect(curve(FORT.array, 1)).toBeCloseTo(1 + FORT.array.cap * (1 - FORT.array.r), 10);
    expect(curve(FORT.array, 200)).toBeCloseTo(1 + FORT.array.cap, 6);
  });
});

describe('fortress: forge', () => {
  it('money when short, phase outside a run, creates s.fort and emits', () => {
    const s = arena();
    s.money = FORT.forge.base - 1;
    expect(forge(s)).toEqual({ ok: false, reason: 'money' });
    expect(s.fort).toBeUndefined();
    s.money = FORT.forge.base;
    expect(forge(s).ok).toBe(true);
    expect(s.money).toBe(0);
    expect(s.fort).toMatchObject({ oasite: 1, forged: 1 });
    const ev = ofType(drainEvents(s), 'fort');
    expect(ev).toEqual([expect.objectContaining({ k: 'forge', a: FORT.forge.base, b: 1 })]);
    for (const phase of ['menu', 'won', 'lost'] as const) {
      const m = arena();
      m.phase = phase;
      m.money = 1e6;
      expect(forge(m)).toEqual({ ok: false, reason: 'phase' });
    }
  });
});

describe('fortress: fortify', () => {
  it('requirements and fail reasons', () => {
    const s = arena();
    expect(fortify(s, 'array')).toEqual({ ok: false, reason: 'money' }); // no s.fort = 0 Oasite
    expect(fortify(s, 'nope' as never)).toEqual({ ok: false, reason: 'invalid' });
    const t = withOasite(20);
    expect(fortify(t, 'bastion')).toEqual({ ok: false, reason: 'invalid' }); // cannon level 1
    t.abilities.cannon.level = CANNON_LEVELS.length as 3;
    expect(fortify(t, 'bastion').ok).toBe(true);
    expect(fortify(t, 'flash')).toEqual({ ok: false, reason: 'invalid' }); // rank 1
    const nb = withOasite(5);
    nb.mods.cannonEnabled = false;
    expect(fortify(nb, 'bastion')).toEqual({ ok: false, reason: 'disabled' });
    const ph = withOasite(2);
    ph.phase = 'won';
    expect(fortify(ph, 'array')).toEqual({ ok: false, reason: 'phase' });
  });

  it('ARRAY writes turretDmgMult (multiplies with a boon) and deducts Oasite', () => {
    const s = withOasite(3);
    applyBoon(s, 'hotrounds');
    const boon = s.mods.turretDmgMult;
    for (let i = 0; i < 3; i++) expect(fortify(s, 'array').ok).toBe(true);
    expect(s.fort!.oasite).toBe(0);
    expect(s.mods.turretDmgMult).toBeCloseTo(boon * curve(FORT.array, 3), 10);
    const ev = ofType(drainEvents(s), 'fort');
    expect(ev.at(-1)).toMatchObject({ k: 'fortify', a: FORT_TRACKS.indexOf('array'), b: 3 });
  });

  it('BASTION raises cannonStats damage', () => {
    const s = withOasite(2);
    s.abilities.cannon.level = 3;
    const before = cannonStats(s).damage;
    fortify(s, 'bastion');
    expect(cannonStats(s).damage).toBeCloseTo(before * curve(FORT.bastion, 1), 8);
  });

  it('rank 6 unlocks the flash; one charge max', () => {
    const s = withOasite(40);
    for (let i = 0; i < FORT.flash.rank; i++) fortify(s, 'battery');
    expect(fortRank(s)).toBe(FORT.flash.rank);
    expect(fortify(s, 'flash').ok).toBe(true);
    expect(s.fort!.charge).toBe(1);
    expect(fortify(s, 'flash')).toEqual({ ok: false, reason: 'maxLevel' });
  });
});

describe('fortress: plating', () => {
  it('absorbs a raider leak; the leak still counts', () => {
    const s = withOasite(2);
    fortify(s, 'plating');
    const core = s.coreHp;
    const e = spawnEnemy(s, 'raider', 'A', laneOf(s, 'A').length - 0.01);
    const leaks = s.stats.leaks;
    const ev = stepN(s, 2);
    expect(s.enemies.includes(e)).toBe(false);
    const leak = ENEMIES.raider.leak;
    const absorbed = Math.min(FORT.plating.plates, leak);
    expect(s.coreHp).toBe(core - (leak - absorbed));
    expect(s.stats.leaks).toBe(leaks + 1);
    expect(ofType(ev, 'fort').some((x) => x.k === 'plate' && x.a === absorbed)).toBe(true);
  });
  it('a boss leak ignores plating', () => {
    const s = withOasite(2);
    s.config.god = false;
    fortify(s, 'plating');
    spawnEnemy(s, 'leviathan', 'A', laneOf(s, 'A').length - 0.01, { burrowed: false });
    stepN(s, 2);
    expect(s.fort!.plating).toBe(FORT.plating.plates);
  });
  it('cap = ceil(startCore × capFrac); maxLevel at cap; Glass Core', () => {
    const s = withOasite(60);
    const cap = platingCap(s);
    expect(cap).toBe(Math.ceil(s.mods.startCore * FORT.plating.capFrac));
    while (fortify(s, 'plating').ok);
    expect(s.fort!.plating).toBe(cap);
    expect(fortify(s, 'plating')).toEqual({ ok: false, reason: 'maxLevel' });
    const g = createGame({ seed: 1, mutators: ['glass'] });
    expect(g.mods.startCore).toBe(5);
    expect(platingCap(g)).toBe(3);
  });
});

describe('fortress: wall guns', () => {
  it('no gun below tier 1; gun hits the enemy nearest the gate in range, not boosted by turretDmgMult', () => {
    const s = withOasite(1);
    const g = mapOf(s).gates[0]!;
    const lane = laneOf(s, 'A');
    const near = spawnEnemy(s, 'walker', 'A', lane.length - 2, { hp: 1e6, maxHp: 1e6 });
    spawnEnemy(s, 'walker', 'A', lane.length - 8, { hp: 1e6, maxHp: 1e6 });
    drainEvents(s);
    updateFortress(s, 1 / 60);
    expect(ofType(drainEvents(s), 'hit')).toHaveLength(0);
    s.mods.turretDmgMult = 10;
    fortify(s, 'battery');
    drainEvents(s);
    updateFortress(s, 1 / 60);
    const hits = ofType(drainEvents(s), 'hit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ id: near.id, src: 'fort' });
    expect(hits[0]!.dmg).toBeLessThanOrEqual(gunDamage(s)); // armour may shave it; never × turretDmgMult
    expect(Math.hypot(near.x - g.x, near.z - g.z)).toBeLessThanOrEqual(FORT.battery.range);
  });
  it('ignores burrowed and out-of-range enemies; damage grows past the gun count', () => {
    const s = withOasite(30);
    for (let i = 0; i < FORT.battery.guns; i++) fortify(s, 'battery');
    const base = gunDamage(s);
    spawnEnemy(s, 'raider', 'A', laneOf(s, 'A').length - 1, { burrowed: true });
    spawnEnemy(s, 'raider', 'A', 0);
    drainEvents(s);
    for (let i = 0; i < 30; i++) updateFortress(s, 1 / 60);
    expect(ofType(drainEvents(s), 'hit')).toHaveLength(0);
    fortify(s, 'battery');
    expect(gunDamage(s)).toBeCloseTo(base * curve(FORT.battery, 1), 8);
  });
  it('Twin Maw: gun 1 covers gate 1', () => {
    const s = createGame({ seed: 1, map: 'twinmaw', startMoney: 1e9 });
    s.phase = 'playing'; s.countdown = -1; s.wave = 1;
    for (let i = 0; i < 4; i++) forge(s);
    fortify(s, 'battery'); fortify(s, 'battery');
    const gates = mapOf(s).gates;
    expect(gates.length).toBeGreaterThan(1);
    // an enemy near gate 1 only: find the lane whose end is nearest gate 1
    const lane = mapOf(s).groundLanes.find((id) => { const p = laneOf(s, id); const end = mapOf(s).lanes[id]!.at(-1)!; return Math.hypot(end.x - gates[1]!.x, end.z - gates[1]!.z) < 10 && p.length > 0; })!;
    const e = spawnEnemy(s, 'walker', lane, laneOf(s, lane).length - 2, { hp: 1e6, maxHp: 1e6 });
    drainEvents(s);
    s.fort!.gunCd = [1, 0, 1, 1];
    updateFortress(s, 1 / 60);
    const guns = ofType(drainEvents(s), 'fort').filter((x) => x.k === 'gun');
    expect(guns).toEqual([expect.objectContaining({ a: 1, b: e.id })]);
  });
});

describe('fortress: green flash', () => {
  function charged(): GameState {
    const s = withOasite(40);
    for (let i = 0; i < FORT.flash.rank; i++) fortify(s, 'array');
    fortify(s, 'flash');
    drainEvents(s);
    return s;
  }
  it('fails: invalid without charge, cooldown while pending / cooling', () => {
    const s = arena();
    expect(fireFlash(s)).toEqual({ ok: false, reason: 'invalid' });
    const c = charged();
    expect(fireFlash(c).ok).toBe(true);
    expect(fireFlash(c)).toEqual({ ok: false, reason: 'invalid' }); // charge spent
    c.fort!.charge = 1;
    expect(fireFlash(c)).toEqual({ ok: false, reason: 'cooldown' }); // telegraph pending
  });
  it('lands after the delay: frac / bossFrac of max HP + shield, burrowed untouched, survivors stunned', () => {
    const s = charged();
    const a = spawnEnemy(s, 'shieldbearer', 'A', 10, { hp: 1e5, maxHp: 1e5, shield: 0, maxShield: 1e4 });
    const boss = spawnEnemy(s, 'walker', 'B', 10, { hp: 1e5, maxHp: 1e5, shield: 0, maxShield: 0 });
    const bur = spawnEnemy(s, 'raider', 'A', 5, { burrowed: true });
    const burHp = bur.hp;
    (boss as { type: string }).type = 'leviathan';
    boss.burrowed = false;
    fireFlash(s);
    const steps = Math.ceil(FORT.flash.delay * 60);
    let ev = [] as ReturnType<typeof drainEvents>;
    for (let i = 0; i < steps - 2; i++) { updateFortress(s, 1 / 60); ev.push(...drainEvents(s)); }
    expect(ofType(ev, 'fort').some((x) => x.k === 'flash')).toBe(false);
    for (let i = 0; i < 4; i++) { updateFortress(s, 1 / 60); ev.push(...drainEvents(s)); }
    const fl = ofType(ev, 'fort').find((x) => x.k === 'flash')!;
    expect(fl.b).toBe(2);
    expect(a.hp).toBeCloseTo(1e5 - FORT.flash.frac * (1e5 + 1e4), 3);
    expect(boss.hp).toBeCloseTo(1e5 - FORT.flash.bossFrac * 1e5, 3);
    expect(bur.hp).toBe(burHp);
    expect(a.stunT).toBeCloseTo(FORT.flash.stun, 5);
    expect(s.fort!).toMatchObject({ flashT: -1, flashes: 1 });
    expect(s.fort!.flashCd).toBeGreaterThan(FORT.flash.cooldown - 0.1);
    ev = [];
  });
  it('bypasses a Bulwark wall (splash)', () => {
    const s = charged();
    const lane = laneOf(s, 'A');
    spawnEnemy(s, 'bulwark', 'A', lane.length - 20);
    const behind = spawnEnemy(s, 'raider', 'A', lane.length - 22, { hp: 1e4, maxHp: 1e4 });
    fireFlash(s);
    for (let i = 0; i < 40; i++) updateFortress(s, 1 / 60);
    expect(behind.hp).toBeCloseTo(1e4 * (1 - FORT.flash.frac), 3);
  });
});

describe('fortress: identity, serialize, snapshot', () => {
  it('a run without fortress commands has no s.fort', () => {
    const s = runBot({ seed: 2 }, 3600, { fortress: 'off' });
    expect(s.fort).toBeUndefined();
    expect(serialize(s)).not.toContain('"fort"');
    expect(toSnapshot(s).fort).toBeNull();
  });
  it('round trip with a populated fort; garbage rejected; missing fort loads', () => {
    const s = withOasite(8);
    fortify(s, 'battery'); fortify(s, 'array');
    const back = deserialize(serialize(s))!;
    expect(back.fort).toEqual(s.fort);
    const bad = JSON.parse(serialize(s));
    bad.state.fort = { oasite: 'x' };
    expect(deserialize(JSON.stringify(bad))).toBeNull();
    bad.state.fort = undefined;
    expect(deserialize(JSON.stringify(bad))!.fort).toBeUndefined();
    const snap = toSnapshot(s).fort!;
    expect(snap).toMatchObject({ rank: 2, forgePrice: forgePrice(s), platingCap: platingCap(s) });
    snap.gunCd.push(99);
    expect(s.fort!.gunCd.length).toBe(FORT.battery.guns);
  });
});

describe('fortress: replay', () => {
  it('commands validate; unknown track rejected', () => {
    expect(validateCommand({ c: 'forge' })).toEqual({ c: 'forge' });
    expect(validateCommand({ c: 'fireFlash' })).toEqual({ c: 'fireFlash' });
    expect(validateCommand({ c: 'fortify', track: 'plating' })).toEqual({ c: 'fortify', track: 'plating' });
    expect(validateCommand({ c: 'fortify', track: 'moat' })).toBeNull();
    expect(validateCommand({ c: 'fortify' })).toBeNull();
  });

  it('a recorded bot run that forges, fortifies and flashes verifies and round-trips the link codec', () => {
    const cfg = { seed: 1, map: 'glasspan' as const, length: 'siege' as const, difficulty: 'recruit' as const };
    const s = createGame(cfg);
    const bot = createBot();
    bot.rec = new Recorder();
    let guard = 0;
    const has = (c: string) => bot.rec!.log.some((e) => e.cmd.c === c);
    while (s.phase !== 'lost' && guard++ < 60 * 60 * 90) {
      botTick(bot, s); step(s, 1 / 60); s.events.length = 0;
      if (s.phase === 'won') bot.rec.exec(s, { c: 'continueEndless' });
      if (has('fireFlash') && s.wave >= 22) break;
    }
    expect(has('forge') && has('fortify') && has('fireFlash')).toBe(true);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log as LoggedCommand[], claim: claimOf(s) };
    expect(verifyReplay(r).status).toBe('verified');
    const back = unpackReplay(packReplay(r))!;
    expect(back.log).toEqual(r.log);
    expect(runReplay(back).state.fort).toEqual(s.fort);
  }, 120_000);
});

describe('fortress: bot', () => {
  it('surplus issues no fortress command before saturation; upgrades:false never does', () => {
    const s = createGame({ seed: 1, map: 'scar' });
    const bot = createBot();
    bot.rec = new Recorder();
    while (s.phase !== 'won' && s.phase !== 'lost') {
      const sat = saturated(s) && s.phase === 'playing';
      const before = bot.rec.log.length;
      botTick(bot, s); step(s, 1 / 60); s.events.length = 0;
      if (!sat) for (const e of bot.rec.log.slice(before)) expect(['forge', 'fortify']).not.toContain(e.cmd.c);
    }
    const b = runBot({ seed: 1, map: 'glasspan' }, 3600, { upgrades: false });
    expect(b.fort).toBeUndefined();
  }, 60_000);
  it('glasspan siege: the default bot spends surplus', () => {
    const s = runBot({ seed: 1, map: 'glasspan' });
    expect(s.fort?.forged ?? 0).toBeGreaterThan(0);
  }, 30_000);
});

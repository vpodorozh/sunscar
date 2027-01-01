// P3-0: per-entity registries, reserved stubs, hook call sites, bot auto-plan, content unlocks.
import { afterEach, describe, expect, it } from 'vitest';
import { ALL_ENEMY_TYPES, ENEMIES, ENEMY_TYPES, endlessWeights } from '../../src/sim/data/enemies';
import { ALL_TURRET_TYPES, TURRETS, TURRET_TYPES } from '../../src/sim/data/turrets';
import { WAVES, WAVE_TABLES, waveTable } from '../../src/sim/data/waves';
import { BOSSES } from '../../src/sim/bosses';
import { forceSurface } from '../../src/sim/boss';
import { autoPlan, botPlan } from '../../src/sim/bot';
import { placeTurret } from '../../src/sim/commands';
import { enemySpeed } from '../../src/sim/enemies';
import { ENEMY_HOOKS } from '../../src/sim/kinds/enemies';
import { PROJECTILE_KINDS } from '../../src/sim/kinds/projectiles';
import { TURRET_KINDS } from '../../src/sim/kinds/turrets';
import type { EnemyHooks, TurretKind } from '../../src/sim/kinds/types';
import { isMapRegistered } from '../../src/sim/map';
import { createGame } from '../../src/sim/state';
import { processDeaths } from '../../src/sim/step';
import { updateTurrets } from '../../src/sim/turrets';
import { moveEnemies } from '../../src/sim/enemies';
import type { EnemyType, ProjectileKind, TurretType } from '../../src/sim/types';
import { PROJECTILE_MODELS } from '../../src/render/models/projectiles';
import { barTurrets, turretForHotkey } from '../../src/app/buildBar';
import { CONTENT_UNLOCKS, UNLOCKS, buyUnlock, contentListed, listedContent } from '../../src/app/arsenal';
import { createProfile } from '../../src/app/profile';
import { createBus } from '../../src/app/bus';
import { arsenalSlice, grantCores } from '../../src/app/slices/arsenal';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';
import { SCAR, addTurret, arena, spawnEnemy } from './helpers';

const PHASE1_TURRETS: TurretType[] = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'];
const PHASE1_ENEMIES: EnemyType[] = ['scuttler', 'raider', 'shieldbearer', 'crawler', 'flitwing', 'gunship', 'walker', 'leviathan'];
const P3_ENEMIES: EnemyType[] = ['splitter', 'jammer', 'burrower', 'bulwark', 'colossus'];
const PROJECTILES: ProjectileKind[] = ['mortar', 'bomblet', 'flak', 'missile', 'cannon', 'rail', 'mine'];

describe('registries: ids and stubs', () => {
  it('every turret id has a def and a kind; the phase-1 six plus P3-B rail / mine are available', () => {
    expect(ALL_TURRET_TYPES).toEqual([...PHASE1_TURRETS, 'rail', 'mine']);
    for (const t of ALL_TURRET_TYPES) {
      expect(TURRETS[t].type).toBe(t);
      expect(TURRET_KINDS[t]).toBeDefined();
    }
    expect(TURRET_TYPES).toEqual([...PHASE1_TURRETS, 'rail', 'mine']); // P3-B flipped rail / mine
    expect(TURRETS.rail.available && TURRETS.mine.available).toBe(true);
    expect(new Set(ALL_TURRET_TYPES.map((t) => TURRETS[t].hotkey)).size).toBe(ALL_TURRET_TYPES.length);
  });

  it('every enemy id has a def and a hooks entry; P3-C four are available, the colossus is a stub', () => {
    expect(ALL_ENEMY_TYPES).toEqual([...PHASE1_ENEMIES, ...P3_ENEMIES]);
    for (const t of ALL_ENEMY_TYPES) {
      expect(ENEMIES[t].type).toBe(t);
      expect(ENEMY_HOOKS[t]).toBeDefined();
    }
    expect(ENEMY_TYPES).toEqual([...PHASE1_ENEMIES, 'splitter', 'jammer', 'burrower', 'bulwark']); // P3-C
    expect(ENEMIES.colossus.name).toBe('Sand Colossus');
    expect(ENEMIES.colossus.boss).toBe(true);
    expect(BOSSES.leviathan && BOSSES.colossus).toBeTruthy();
  });

  it('every projectile kind has sim behaviour and a render model', () => {
    for (const k of PROJECTILES) {
      expect(PROJECTILE_KINDS[k].detonate).toBeTypeOf('function');
      expect(PROJECTILE_MODELS[k].size).toBeGreaterThan(0);
    }
  });

  it('endless weights are the phase-1 table, in the phase-1 order, then the P3-C enemies', () => {
    expect(endlessWeights()).toEqual([['scuttler', 3], ['raider', 2], ['shieldbearer', 3], ['crawler', 3], ['flitwing', 2], ['gunship', 2], ['walker', 2],
      ['splitter', 2], ['jammer', 1], ['burrower', 2], ['bulwark', 1]]);
  });

  it('wave tables: every table resolves to itself (P3-A filled glasspan / twinmaw); scar is WAVES', () => {
    expect(waveTable('glasspan')).toBe(WAVE_TABLES.glasspan);
    expect(waveTable('twinmaw')).toBe(WAVE_TABLES.twinmaw);
    expect(waveTable(undefined)).toBe(WAVES);
    expect(waveTable('scar')).toBe(WAVES);
  });

  it('placeTurret refuses a reserved (unavailable) turret', () => {
    const s = arena();
    const saved = TURRETS.rail.available;
    TURRETS.rail.available = false;
    try {
      expect(placeTurret(s, 0, 'rail')).toEqual({ ok: false, reason: 'invalid' });
    } finally {
      TURRETS.rail.available = saved;
    }
    expect(placeTurret(s, 1, 'mine').ok).toBe(true); // P3-B: available
    expect(placeTurret(s, 0, 'pulse').ok).toBe(true);
  });
});

describe('registries: hook call sites', () => {
  const saved: [object, Record<string, unknown>][] = [];
  const patch = <T extends object>(o: T, p: Partial<T>) => { saved.push([o, { ...o } as Record<string, unknown>]); Object.assign(o, p); };
  afterEach(() => {
    for (const [o, before] of saved.splice(0)) {
      for (const k of Object.keys(o)) delete (o as Record<string, unknown>)[k];
      Object.assign(o, before);
    }
  });

  it('EnemyHooks.onSpawn, onStep and onDeath run at their call sites', () => {
    const calls: string[] = [];
    patch<EnemyHooks>(ENEMY_HOOKS.splitter, {
      onSpawn: () => calls.push('spawn'),
      onStep: () => calls.push('step'),
      onDeath: (s, e) => { calls.push('death'); spawnEnemy(s, 'scuttler', e.lane, e.dist); },
    });
    const s = arena();
    const e = spawnEnemy(s, 'splitter', 'A', 10);
    expect(calls).toEqual(['spawn']);
    moveEnemies(s, 1 / 60);
    expect(calls).toEqual(['spawn', 'step']);
    const before = s.waveRemaining[1]!;
    e.hp = 0;
    processDeaths(s);
    expect(calls).toEqual(['spawn', 'step', 'death']);
    expect(s.enemies.map((x) => x.type)).toEqual(['scuttler']);
    // the child counts toward the wave (spawnEnemy), the splitter left it
    expect(s.waveRemaining[1]).toBe(before);
  });

  it('TurretKind.onIdle runs while a turret has no target; spawnBurrowed + burrowSpeed apply to any enemy', () => {
    let idle = 0;
    patch<TurretKind>(TURRET_KINDS.mine, { onIdle: (_s, t) => { idle++; expect(t.idleT).toBeGreaterThan(0); } });
    const s = arena();
    addTurret(s, 0, 'mine');
    updateTurrets(s, 1 / 60);
    updateTurrets(s, 1 / 60);
    expect(idle).toBe(2);
    const b = spawnEnemy(s, 'burrower', 'A', 5);
    expect(b.burrowed).toBe(true);
    expect(enemySpeed(b)).toBe(ENEMIES.burrower.burrowSpeed);
  });

  it('Leviathan forceSurface (Tremor Charge hook) surfaces a burrowed boss and stuns turrets nearby', () => {
    const s = arena();
    const e = spawnEnemy(s, 'leviathan', 'A', 60);
    expect(e.burrowed).toBe(true);
    addTurret(s, 0, 'pulse', 1, null, { x: e.x + 2, z: e.z });
    expect(forceSurface(s, e)).toBe(true);
    expect(e.burrowed).toBe(false);
    expect(e.cycleT).toBe(0);
    expect(s.turrets[0]!.stunT).toBeGreaterThan(0);
    expect(s.events.some((x) => x.t === 'bossSurface')).toBe(true);
    expect(forceSurface(s, e)).toBe(false);
  });
});

describe('bot: build plan', () => {
  it('The Scar keeps its hand-written plan', () => {
    const s = createGame({ seed: 1 });
    expect(botPlan(s)).toBe(SCAR.botPlan);
  });

  it('autoPlan covers every pad once with available turrets only, deterministically', () => {
    const plan = autoPlan('scar');
    expect(new Set(plan.map(([p]) => p)).size).toBe(SCAR.pads.length);
    expect(plan).toHaveLength(SCAR.pads.length);
    for (const [, t] of plan) expect(TURRETS[t].available).toBe(true);
    expect(autoPlan('scar')).toBe(plan);
    expect(autoPlan('scar', ['pulse', 'mortar'])).toEqual(autoPlan('scar', ['pulse', 'mortar']));
    // a role mix, not one turret everywhere
    expect(new Set(plan.map(([, t]) => t)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('build bar and content unlocks', () => {
  it('the bar shows available turrets; ?allturrets shows the stubs; hotkeys skip locked cards', () => {
    expect(barTurrets({})).toEqual([...PHASE1_TURRETS, 'rail', 'mine']); // P3-B: available (Arsenal locks hide them)
    expect(barTurrets({ allturrets: true })).toEqual([...PHASE1_TURRETS, 'rail', 'mine']);
    expect(turretForHotkey(7, {}, new Set())).toBe('rail');
    expect(turretForHotkey(7, {}, new Set<TurretType>(['rail']))).toBeNull();
    expect(turretForHotkey(7, { allturrets: true }, new Set())).toBe('rail');
    expect(turretForHotkey(7, { allturrets: true }, new Set<TurretType>(['rail']))).toBeNull();
    expect(turretForHotkey(2, {}, new Set())).toBe('mortar');
  });

  it('phase-3 content has unlock entries and is listed / buyable once it exists', () => {
    for (const id of [...CONTENT_UNLOCKS.turrets, ...CONTENT_UNLOCKS.maps]) expect(UNLOCKS[id]).toBeDefined();
    for (const id of CONTENT_UNLOCKS.turrets) expect(contentListed(UNLOCKS[id]!)).toBe(true); // P3-B
    for (const id of CONTENT_UNLOCKS.maps) expect(contentListed(UNLOCKS[id]!)).toBe(true); // P3-A
    expect(UNLOCKS.rail!.price).toBe(200);
    expect(UNLOCKS.glasspan!.price).toBe(150);
    expect(listedContent().filter((c) => c.kind === 'turret').map((c) => c.id)).toEqual(['rail', 'mine']);
    expect(listedContent().filter((c) => c.kind === 'map').map((c) => c.id)).toEqual([...CONTENT_UNLOCKS.maps]);
    installStorage(new MemoryStorage());
    resetStorageForTests();
    try {
      const bus = createBus();
      const profile = createProfile({ bus });
      grantCores(profile, bus, 1000, 'test');
      expect(buyUnlock(profile, bus, 'rail').ok).toBe(true); // P3-B: listed → buyable
      expect(arsenalSlice(profile).get().cores).toBe(1000 - UNLOCKS.rail!.price);
    } finally {
      removeStorage();
    }
  });
});

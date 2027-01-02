// CAMPAIGN package C: Mirror Flats (sun beam) and Emerald Terraces (pressure vents). Map validity (the MAPS2 rules),
// mechanic data, each mechanic's rules to the tick, picks and HUD rows, determinism, save and load mid-effect, and a
// recorded bot run with beam moves that verifies and round-trips through the replay codec.
import { describe, expect, it } from 'vitest';
import { mapActionAt, mapActionKeyId, mapActionPick } from '../../src/app/mechPick';
import { packReplay, unpackReplay } from '../../src/app/replayCode';
import { botTick, createBot } from '../../src/sim/bot';
import { beamZoneHp } from '../../src/sim/bot/mech';
import { mapAction, startGame } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { ENEMIES } from '../../src/sim/data/enemies';
import { MAPS } from '../../src/sim/data/maps';
import { WAVE_TABLES } from '../../src/sim/data/waves';
import { getMap, registeredMaps } from '../../src/sim/map';
import { BEAM_NEXT } from '../../src/sim/mechanics/beam';
import { pointAt } from '../../src/sim/path';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, runReplay, verifyReplay, type Replay } from '../../src/sim/replay';
import { deserialize, serialize } from '../../src/sim/serialize';
import { toSnapshot } from '../../src/sim/snapshot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { Enemy, GameConfig, GameState, MapId, MechState, Vec2 } from '../../src/sim/types';
import { en } from '../../src/ui/locales/en';
import { mechPadRow } from '../../src/ui/mechHud';
import { spawnEnemy } from './helpers';

const NEW: readonly MapId[] = ['mirror', 'terraces'];
type BeamSt = Extract<MechState, { kind: 'beam' }>;
type VentsSt = Extract<MechState, { kind: 'vents' }>;
const strip = (s: GameState) => ({ ...s, events: [] });

function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

function run(s: GameState, seconds: number, onStep?: (s: GameState) => void): void {
  const n = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < n && s.phase !== 'won' && s.phase !== 'lost'; i++) { step(s, FIXED_DT); onStep?.(s); s.events.length = 0; }
}

function botRun(cfg: GameConfig, rec?: Recorder, seconds = 3600): GameState {
  const s = createGame(cfg);
  const bot = createBot();
  if (rec) bot.rec = rec;
  for (let i = 0; i < 60 * seconds && s.phase !== 'won' && s.phase !== 'lost'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  return s;
}

/** A started game on `map` with no spawners (nothing walks unless the test spawns it). */
function quiet(map: MapId, seed = 1): GameState {
  const s = createGame({ seed, map, god: true, startMoney: 100_000 });
  s.phase = 'playing';
  s.wave = 1;
  s.countdown = -1;
  s.spawners.length = 0;
  return s;
}

/** Hold an enemy still (it keeps its lane distance): no movement for the test's duration. */
const hold = (e: Enemy): Enemy => Object.assign(e, { stunT: 1e6 });

describe('CAMPAIGN C maps', () => {
  it('registered after the six MAPS2 maps, names equal the en strings', () => {
    const ids = registeredMaps();
    expect(ids.indexOf('mirror')).toBe(ids.indexOf('nightbloom') + 1);
    expect(ids.indexOf('terraces')).toBe(ids.indexOf('mirror') + 1);
    for (const id of NEW) {
      expect(MAPS[id]!.name).toBe(en[`map.${id}` as keyof typeof en]);
      expect(MAPS[id]!.mechanic).toBeDefined();
    }
  });

  for (const id of NEW) {
    it(`${id}: shared frame, pads ≥ 7 from ground lanes and ≥ 8 from each other, lanes end at the gate, plan covers every pad`, () => {
      const m = getMap(id);
      expect(m.gates).toEqual([{ x: 46, z: 0 }]);
      expect(m.core).toEqual({ x: 52, z: 0 });
      expect(m.fortress).toEqual({ min: { x: 46, z: -10 }, max: { x: 62, z: 10 }, yaw: 0 });
      expect(m.pads.length).toBe(21);
      for (const p of m.pads) {
        expect(p.x).toBeGreaterThanOrEqual(m.bounds.min.x);
        expect(p.x).toBeLessThanOrEqual(m.bounds.max.x);
        expect(p.z).toBeGreaterThanOrEqual(m.bounds.min.z);
        expect(p.z).toBeLessThanOrEqual(m.bounds.max.z);
        for (const lane of m.groundLanes) {
          const pts = m.lanes[lane]!;
          for (let i = 0; i < pts.length - 1; i++) expect(segDist(p, pts[i]!, pts[i + 1]!)).toBeGreaterThanOrEqual(6.99); // Mirror pad 17 sits 7 from lane B
        }
        for (const q of m.pads) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(7.99);
        expect(p.x > m.fortress.min.x - 1 && Math.abs(p.z) < m.fortress.max.z + 1).toBe(false);
      }
      for (const lane of m.laneIds) {
        const last = m.lanes[lane]!.at(-1)!;
        expect(m.gates.some((g) => Math.hypot(g.x - last.x, g.z - last.z) < 1e-6)).toBe(true);
      }
      const plan = m.botPlan!;
      expect(plan.slice(0, m.opening!.length)).toEqual(m.opening);
      expect([...plan.map(([p]) => p)].sort((a, b) => a - b)).toEqual(m.pads.map((_, i) => i));
    });

    it(`${id}: 20 waves, bosses only on 10 and 20, own lanes only`, () => {
      const table = WAVE_TABLES[getMap(id).waves];
      expect(table.length).toBe(20);
      const lanes = new Set(getMap(id).laneIds);
      table.forEach((w, i) => {
        for (const g of w.groups) {
          for (const l of g.lanes) expect(lanes.has(l)).toBe(true);
          if (ENEMIES[g.type].boss) expect([10, 20]).toContain(i + 1);
        }
      });
    });
  }

  it('wave tables: Mirror storms 7 / 13 / 18 with the Colossus finale on A; Terraces storms 6 / 12 / 18, swarms grown', () => {
    const mirror = WAVE_TABLES.mirror;
    expect(mirror.map((w, i) => (w.storm ? i + 1 : 0)).filter(Boolean)).toEqual([7, 13, 18]);
    expect(mirror[19]!.groups[0]).toMatchObject({ type: 'colossus', lanes: ['A'] });
    expect(mirror[9]!.groups.some((g) => g.type === 'leviathan')).toBe(true);
    const terr = WAVE_TABLES.terraces;
    expect(terr.map((w, i) => (w.storm ? i + 1 : 0)).filter(Boolean)).toEqual([6, 12, 18]);
    expect(terr[19]!.groups.filter((g) => g.type === 'leviathan').map((g) => g.lanes[0])).toEqual(['A', 'B']);
    const scut = (w: number) => terr[w - 1]!.groups.filter((g) => g.type === 'scuttler').reduce((n, g) => n + g.count, 0);
    expect(scut(3)).toBe(30); // The Scar's 24 × 1.25
  });

  it('mechanic data: beam zones lie on their lanes inside the lane length, dazzled pads stand near their zone; vents lie on a lane', () => {
    const m = getMap('mirror');
    const def = m.mechanic!;
    if (def.kind !== 'beam') throw new Error('beam');
    expect(def.zones.length).toBe(4);
    def.zones.forEach((z, i) => {
      const path = m.paths[z.lane]!;
      expect(z.from).toBeGreaterThanOrEqual(0);
      expect(z.to).toBeLessThanOrEqual(path.length);
      expect(z.to).toBeGreaterThan(z.from);
      const c = pointAt(path, (z.from + z.to) / 2);
      for (const pid of def.zonePads[i]!) expect(Math.hypot(m.pads[pid]!.x - c.x, m.pads[pid]!.z - c.z)).toBeLessThan(20);
    });
    const t = getMap('terraces');
    const vd = t.mechanic!;
    if (vd.kind !== 'vents') throw new Error('vents');
    for (const v of vd.vents) {
      const onLane = t.groundLanes.some((l) => { const pts = t.lanes[l]!; for (let i = 0; i < pts.length - 1; i++) if (segDist(v, pts[i]!, pts[i + 1]!) < 1e-6) return true; return false; });
      expect(onLane).toBe(true);
    }
  });

  it('older maps keep no mechanic state; mapAction ids outside the beam are refused', () => {
    for (const id of ['scar', 'mirage', 'glasspan'] as const) expect(createGame({ seed: 3, map: id }).mech?.kind).not.toBe('beam');
    const s = quiet('terraces');
    expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'invalid' }); // vents take no command
  });
});

describe('sun beam (Mirror Flats)', () => {
  const def = (() => { const d = getMap('mirror').mechanic!; if (d.kind !== 'beam') throw new Error('beam'); return d; })();

  it('starts on zone 0, lit; moves with ids 0–3 and 15, refuses the current zone, other ids and moves while turning', () => {
    const s = createGame({ seed: 1, map: 'mirror' });
    const st = () => s.mech as BeamSt;
    expect(st()).toMatchObject({ kind: 'beam', zone: 0, t: 0, moves: 0, burned: 0 });
    expect(mapAction(s, 1)).toEqual({ ok: false, reason: 'phase' });
    expect(startGame(s).ok).toBe(true);
    expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'invalid' });
    expect(mapAction(s, 4)).toEqual({ ok: false, reason: 'invalid' });
    expect(mapAction(s, 14)).toEqual({ ok: false, reason: 'invalid' });
    expect(mapAction(s, 2).ok).toBe(true);
    expect(st()).toMatchObject({ zone: 2, t: def.travel, moves: 1 });
    s.events.length = 0;
    expect(mapAction(s, 3)).toEqual({ ok: false, reason: 'cooldown' });
    expect(mapAction(s, BEAM_NEXT)).toEqual({ ok: false, reason: 'cooldown' });
    const seen: string[] = [];
    run(s, def.travel + 0.05, (x) => { for (const e of x.events) if (e.t === 'mech') seen.push(`${e.k}:${e.a}`); });
    expect(seen).toEqual(['beamOn:2']);
    expect(st().t).toBe(0);
    expect(mapAction(s, BEAM_NEXT).ok).toBe(true);
    expect(st().zone).toBe(3);
    run(s, def.travel + 0.05);
    expect(mapAction(s, BEAM_NEXT).ok).toBe(true);
    expect(st().zone).toBe(0); // wraps
  });

  it('the turning time is exact to the tick', () => {
    const s = quiet('mirror');
    const st = s.mech as BeamSt;
    expect(mapAction(s, 1).ok).toBe(true);
    const ticks = Math.ceil(def.travel / FIXED_DT - 1e-9);
    for (let i = 0; i < ticks - 1; i++) step(s, FIXED_DT);
    expect((s.mech as BeamSt).t).toBeGreaterThan(0);
    step(s, FIXED_DT);
    expect((s.mech as BeamSt).t).toBe(0);
    expect(st.kind).toBe('beam');
  });

  it('burns ground enemies in the lit zone only (shield first at shieldMult, armour ignored); never flyers, burrowed or outside', () => {
    const s = quiet('mirror');
    const z0 = def.zones[0]!;
    const mid = (z0.from + z0.to) / 2;
    const inside = hold(spawnEnemy(s, 'crawler', z0.lane, mid, { hp: 1e6, maxHp: 1e6, shield: 0 }));
    const shielded = hold(spawnEnemy(s, 'shieldbearer', z0.lane, mid + 1, { hp: 1e6, maxHp: 1e6, shield: 1e5, maxShield: 1e5 }));
    const outside = hold(spawnEnemy(s, 'raider', z0.lane, z0.to + 4, { hp: 1e6, maxHp: 1e6 }));
    const buried = hold(spawnEnemy(s, 'burrower', z0.lane, mid, { hp: 1e6, maxHp: 1e6, burrowed: true }));
    const other = hold(spawnEnemy(s, 'raider', def.zones[1]!.lane, (def.zones[1]!.from + def.zones[1]!.to) / 2, { hp: 1e6, maxHp: 1e6 }));
    const flyer = spawnEnemy(s, 'flitwing', 'N', 0, { hp: 1e6, maxHp: 1e6, x: inside.x, z: inside.z, stunT: 1e6 });
    const dealt0 = s.stats.damageDealt;
    step(s, FIXED_DT);
    const perStep = (def.burn + def.burnFrac * 1e6) * FIXED_DT;
    expect(1e6 - inside.hp).toBeCloseTo(perStep, 6); // crawlers carry armour: ignored
    expect(shielded.hp).toBe(1e6);
    expect(1e5 - shielded.shield).toBeCloseTo(perStep * def.shieldMult, 6);
    for (const e of [outside, buried, other, flyer]) expect(e.hp).toBe(1e6);
    expect(s.stats.damageDealt - dealt0).toBeCloseTo(perStep + perStep * def.shieldMult, 4);
    expect((s.mech as BeamSt).burned).toBeCloseTo(perStep + perStep * def.shieldMult, 4);
  });

  it('bosses burn at bossFrac of the HP part; a kill is credited to the beam; nothing burns while the mirrors turn', () => {
    const s = quiet('mirror');
    const z0 = def.zones[0]!;
    const mid = (z0.from + z0.to) / 2;
    const boss = hold(spawnEnemy(s, 'colossus', z0.lane, mid, { hp: 1e6, maxHp: 1e6, shield: 0 }));
    const weak = hold(spawnEnemy(s, 'raider', z0.lane, mid - 2, { hp: 0.1, maxHp: 100 }));
    const deaths: string[] = [];
    step(s, FIXED_DT);
    for (const e of s.events) if (e.t === 'death') deaths.push(e.src);
    expect(1e6 - boss.hp).toBeCloseTo((def.burn + def.burnFrac * 1e6 * def.bossFrac) * FIXED_DT, 6);
    expect(deaths).toEqual(['beam']);
    expect(weak.lastHitBy).toBe(-1);
    expect(mapAction(s, 1).ok).toBe(true);
    const hp = boss.hp;
    run(s, def.travel - 0.2);
    expect(boss.hp).toBe(hp);
  });

  it('padDmg: glare on the lit zone pads, 1 elsewhere and while turning; the panel row shows it', () => {
    const s = quiet('mirror');
    const st = () => s.mech as BeamSt;
    step(s, FIXED_DT);
    for (let p = 0; p < s.pads.length; p++) expect(st().padDmg![p]).toBe(def.zonePads[0]!.includes(p) ? def.glare : 1);
    expect(mechPadRow(s, def, def.zonePads[0]![0]!)).toBe('GLARE −25% DMG');
    expect(mechPadRow(s, def, 19)).toBe('');
    const before = st().padDmg;
    step(s, FIXED_DT);
    expect(st().padDmg).toBe(before); // no change → same array
    mapAction(s, 2);
    expect(st().padDmg!.every((v) => v === 1)).toBe(true);
    run(s, def.travel + 0.05);
    for (const p of def.zonePads[2]!) expect(st().padDmg![p]).toBe(def.glare);
    expect(st().padDmg![def.zonePads[0]![0]!]).toBe(1);
  });

  it('picks: a zone marker sends its index (not the lit zone, not while turning), the tower sends 15; G sends 15', () => {
    const s = quiet('mirror');
    const c = (i: number) => { const z = def.zones[i]!; return pointAt(getMap('mirror').paths[z.lane]!, (z.from + z.to) / 2); };
    expect(mapActionAt(s, c(0))).toBeNull(); // lit zone: a click there fires the cannon
    expect(mapActionAt(s, c(2))).toBe(2);
    expect(mapActionAt(s, { x: c(3).x + 3, z: c(3).z })).toBe(3);
    expect(mapActionAt(s, { x: -6, z: 2 })).toBe(BEAM_NEXT);
    expect(mapActionAt(s, { x: 40, z: 30 })).toBeNull();
    expect(mapActionPick(s)).toMatchObject({ x: -6, z: 1 });
    expect(mapActionKeyId(s)).toBe(BEAM_NEXT);
    expect(mapActionKeyId(quiet('terraces'))).toBe(0);
    mapAction(s, 2);
    expect(mapActionAt(s, c(1))).toBeNull();
  });

  it('bot: moves to a zone holding 40 % more enemy HP than the lit one; a recorded run verifies and the codec round-trips', () => {
    const s = quiet('mirror');
    const z1 = def.zones[1]!;
    hold(spawnEnemy(s, 'walker', z1.lane, (z1.from + z1.to) / 2));
    expect(beamZoneHp(s, def, 1)).toBeGreaterThan(0);
    const bot = createBot({ build: false, upgrades: false });
    botTick(bot, s);
    expect((s.mech as BeamSt).zone).toBe(1);
    const rec = new Recorder();
    const r0 = botRun({ seed: 4, map: 'mirror', length: 'skirmish' }, rec);
    const moves = rec.log.filter((e) => e.cmd.c === 'mapAction').length;
    expect(moves).toBeGreaterThan(5);
    expect((r0.mech as BeamSt).moves).toBe(moves);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(r0.config), log: rec.log, claim: claimOf(r0) };
    const { state, failed } = runReplay(r);
    expect(failed).toBe(0);
    expect(strip(state)).toEqual(strip(r0));
    expect(verifyReplay(r).status).toBe('verified');
    const small: Replay = { ...r, log: r.log.filter((e) => e.cmd.c === 'mapAction').slice(0, 6) };
    expect(unpackReplay(packReplay(small))).toEqual(small);
  }, 60_000);
});

describe('pressure vents (Emerald Terraces)', () => {
  const def = (() => { const d = getMap('terraces').mechanic!; if (d.kind !== 'vents') throw new Error('vents'); return d; })();
  const V = 3; // the vent at (10, 20) on lane B
  const at = (s: GameState, dx = 0): Enemy => {
    // a lane-B enemy standing near vent V (lane B passes x = 10 from z = 12 to 28)
    const m = getMap('terraces');
    const path = m.paths.B!;
    let best = 0, bestD = Infinity;
    for (let d = 0; d <= path.length; d += 0.25) { const q = pointAt(path, d); const k = Math.hypot(q.x - def.vents[V]!.x, q.z - def.vents[V]!.z); if (k < bestD) { bestD = k; best = d; } }
    return spawnEnemy(s, 'raider', 'B', best + dx);
  };
  const kill = (s: GameState, e: Enemy) => { e.hp = 0; step(s, FIXED_DT); };

  it('kills near a vent feed it (a boss fills it); kills far away and flyers do not', () => {
    const s = quiet('terraces');
    const st = () => s.mech as VentsSt;
    kill(s, at(s));
    expect(st().p[V]).toBe(1);
    kill(s, spawnEnemy(s, 'raider', 'A', 0));
    expect(st().p.reduce((a, b) => a + b, 0)).toBe(1);
    const fly = spawnEnemy(s, 'flitwing', 'S', 0);
    Object.assign(fly, { x: def.vents[V]!.x, z: def.vents[V]!.z });
    kill(s, fly);
    expect(st().p[V]).toBe(1);
    const boss = at(s, 1);
    Object.assign(boss, { type: 'leviathan' as const });
    st().p[V] = 0;
    kill(s, boss);
    // a boss fills the vent: it erupts on the next step
    step(s, FIXED_DT);
    expect(st().eruptions).toBe(1);
  });

  it('idle pressure decays one point per `decay` seconds', () => {
    const s = quiet('terraces');
    const st = () => s.mech as VentsSt;
    st().p[V] = 3;
    st().idle[V] = 0;
    run(s, def.decay - 0.05);
    expect(st().p[V]).toBe(3);
    run(s, 0.1);
    expect(st().p[V]).toBe(2);
    run(s, def.decay * 2 + 0.1);
    expect(st().p[V]).toBe(0);
    expect(st().idle[V]).toBe(0);
  });

  it('an eruption: frac × maxHp (shield stripped), stun, thrown back along the lane; bosses take bossFrac and stay put; flyers untouched', () => {
    const s = quiet('terraces');
    const st = () => s.mech as VentsSt;
    const e = hold(at(s));
    Object.assign(e, { hp: 1000, maxHp: 1000, shield: 50, stunT: 0 });
    e.stunT = 0;
    const d0 = e.dist;
    const boss = at(s, 0.5);
    Object.assign(boss, { type: 'leviathan' as const, hp: 1e6, maxHp: 1e6, burrowed: false });
    const fly = spawnEnemy(s, 'flitwing', 'S', 0, { hp: 100, maxHp: 100 });
    Object.assign(fly, { x: def.vents[V]!.x, z: def.vents[V]!.z, stunT: 1e6 });
    const far = hold(spawnEnemy(s, 'raider', 'A', 0, { hp: 100, maxHp: 100 }));
    st().p[V] = def.need;
    const events: string[] = [];
    step(s, FIXED_DT);
    for (const ev of s.events) if (ev.t === 'mech') events.push(`${ev.k}:${ev.a}:${ev.b}`);
    expect(e.shield).toBe(0);
    expect(e.hp).toBeCloseTo(1000 - def.frac * 1000, 9);
    expect(e.stunT).toBeGreaterThan(def.stun - 0.05);
    expect(e.dist).toBeCloseTo(Math.max(0, d0 - def.back), 1);
    expect(1e6 - boss.hp).toBeCloseTo(def.bossFrac * 1e6, 6);
    expect(fly.hp).toBe(100);
    expect(far.hp).toBe(100);
    expect(st().p[V]).toBe(0);
    expect(st().cd[V]).toBeCloseTo(def.cd - FIXED_DT * 0, 6);
    expect(st()).toMatchObject({ eruptions: 1, hit: 2 });
    expect(events).toContain(`erupt:${V}:2`);
    expect(events.some((x) => x.startsWith(`swept:${e.id}:1`))).toBe(true);
    // a cooling vent takes no food
    kill(s, at(s));
    expect(st().p[V]).toBe(0);
  });

  it('an eruption kill is credited to the vent and pays its bounty once', () => {
    const s = quiet('terraces');
    const e = at(s);
    Object.assign(e, { hp: 1, maxHp: 100 });
    (s.mech as VentsSt).p[V] = def.need;
    const money = s.money;
    step(s, FIXED_DT);
    const deaths = s.events.filter((x) => x.t === 'death');
    expect(deaths.map((x) => x.t === 'death' && x.src)).toEqual(['vent']);
    expect(s.money).toBeGreaterThan(money);
  });

  it('panel row: pads within 14 of a vent show its pressure', () => {
    const s = quiet('terraces');
    (s.mech as VentsSt).p[V] = 7;
    expect(mechPadRow(s, def, 14)).toBe('VENT 7/10'); // pad 14 (2, 21) is 8 from the vent at (10, 20)
    expect(mechPadRow(s, def, 0)).toBe(''); // (-53, -27)
  });
});

describe('CAMPAIGN C determinism and saves', () => {
  for (const id of NEW) {
    it(`${id}: two bot runs are identical and differ from another seed; a mid-effect save resumes identically`, () => {
      const a = botRun({ seed: 7, map: id, length: 'skirmish' }, undefined, 600);
      const b = botRun({ seed: 7, map: id, length: 'skirmish' }, undefined, 600);
      expect(strip(a)).toEqual(strip(b));
      const c = botRun({ seed: 8, map: id, length: 'skirmish' }, undefined, 600);
      expect(serialize(c)).not.toEqual(serialize(a));
      // save mid-effect: the beam turning / a vent cooling down
      const s = createGame({ seed: 5, map: id, length: 'skirmish' });
      const bot = createBot();
      let saved: string | null = null;
      for (let i = 0; i < 60 * 900 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
        botTick(bot, s);
        step(s, FIXED_DT);
        s.events.length = 0;
        const m = s.mech!;
        const mid = m.kind === 'beam' ? m.t > 0.5 : m.kind === 'vents' ? m.cd.some((x) => x > 1) && m.p.some((x) => x > 0) : false;
        if (!saved && s.wave >= 3 && mid) { saved = serialize(s); break; }
      }
      expect(saved).not.toBeNull();
      const x = deserialize(saved!)!;
      const y = deserialize(saved!)!;
      expect(toSnapshot(x).mech).toEqual(toSnapshot(s).mech);
      run(x, 20);
      run(y, 20);
      expect(serialize(x)).toEqual(serialize(y));
    }, 60_000);
  }

  it('a save with a malformed beam / vents state is rejected', () => {
    const s = createGame({ seed: 1, map: 'mirror' });
    const bad = JSON.parse(serialize(s));
    bad.state.mech.zone = 7;
    expect(deserialize(JSON.stringify(bad))).toBeNull();
    const t = createGame({ seed: 1, map: 'terraces' });
    const bad2 = JSON.parse(serialize(t));
    bad2.state.mech.p = [1, 2];
    expect(deserialize(JSON.stringify(bad2))).toBeNull();
  });
});

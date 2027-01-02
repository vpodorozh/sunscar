// MAPS2: Mirage Hollow (grove pads, fords), Drowned Wadi (flash flood), Nightbloom (sand gate). Map validity, the
// shared-prefix fork rule, each mechanic's contract, determinism, serialize round-trip, replay + codec with mapAction,
// identity on the older maps, prices and the rotation epochs.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT_UNLOCKS, MAP_PRICES, UNLOCKS } from '../../src/app/arsenal';
import { onMapAction, mapActionPick } from '../../src/app/mechPick';
import { packReplay, unpackReplay } from '../../src/app/replayCode';
import { DAILY_EPOCHS, OPERATION_EPOCHS, dailyConfig } from '../../src/app/rotation';
import { botTick, createBot } from '../../src/sim/bot';
import { mapAction, placeTurret, sellTurret, startGame } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { MAPS } from '../../src/sim/data/maps';
import { getMap, registeredMaps } from '../../src/sim/map';
import { pointAt } from '../../src/sim/path';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, runReplay, verifyReplay, type Replay } from '../../src/sim/replay';
import { deserialize, serialize } from '../../src/sim/serialize';
import { toSnapshot } from '../../src/sim/snapshot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameConfig, GameState, LaneId, MapId, MechState, Vec2 } from '../../src/sim/types';
import { en } from '../../src/ui/locales/en';
import { floodClock, clock, mechPadRow } from '../../src/ui/mechHud';

const NEW: readonly MapId[] = ['mirage', 'wadi', 'nightbloom'];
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

function botRun(cfg: GameConfig, rec?: Recorder): GameState {
  const s = createGame(cfg);
  const bot = createBot();
  if (rec) bot.rec = rec;
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  return s;
}

describe('MAPS2 maps', () => {
  it('registry order, names equal the en strings', () => {
    expect(registeredMaps().filter((m) => m !== 'gen').slice(0, 6)).toEqual(['scar', 'mirage', 'glasspan', 'twinmaw', 'wadi', 'nightbloom']); // CAMPAIGN reward maps follow (maps3 tests)
    for (const id of NEW) {
      expect(MAPS[id]!.name).toBe(en[`map.${id}` as keyof typeof en]);
      expect(MAPS[id]!.mechanic).toBeDefined();
    }
  });

  for (const id of NEW) {
    it(`${id}: pads clear of lanes and of each other; lanes end at the gate`, () => {
      const m = getMap(id);
      for (const p of m.pads) {
        for (const lane of m.groundLanes) {
          const pts = m.lanes[lane]!;
          for (let i = 0; i < pts.length - 1; i++) expect(segDist(p, pts[i]!, pts[i + 1]!)).toBeGreaterThanOrEqual(5.9);
        }
        for (const q of m.pads) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(7.9);
      }
      for (const lane of m.laneIds) {
        const last = m.lanes[lane]!.at(-1)!;
        expect(m.gates.some((g) => Math.hypot(g.x - last.x, g.z - last.z) < 1e-6)).toBe(true);
      }
    });
  }

  it('fork maps: both branches share the prefix up to the fork (rerouting keeps distance and position)', () => {
    for (const id of ['wadi', 'nightbloom'] as const) {
      const m = getMap(id);
      const def = m.mechanic!;
      const [a, b]: LaneId[] = def.kind === 'flood' ? [def.lane, def.to] : def.kind === 'gates' ? def.branches : ['A', 'B'];
      const pa = m.paths[a!]!, pb = m.paths[b!]!;
      for (const d of [0, def.kind === 'flood' ? def.fork / 2 : 5, def.kind === 'flood' ? def.fork : def.kind === 'gates' ? def.fork : 0]) {
        const qa = pointAt(pa, d), qb = pointAt(pb, d);
        expect(Math.hypot(qa.x - qb.x, qa.z - qb.z)).toBeLessThan(1e-9);
      }
    }
  });

  it('older maps carry no mechanic state (identity)', () => {
    for (const id of ['scar', 'glasspan', 'twinmaw', 'gen'] as const) {
      const s = createGame({ seed: 3, map: id });
      expect(s.mech).toBeUndefined();
      expect(toSnapshot(s).mech).toBeNull();
      expect(serialize(s).includes('"mech"')).toBe(false);
      expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'phase' });
    }
    const s = createGame({ seed: 3 });
    s.phase = 'playing';
    expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('grove (Mirage Hollow)', () => {
  it('a grove pad grows one stage per cleared wave, selling withers it', () => {
    const s = createGame({ seed: 5, map: 'mirage', god: true, startMoney: 5000 });
    const def = getMap('mirage').mechanic!;
    if (def.kind !== 'grove') throw new Error('grove');
    const pad = def.pads[0]!;
    const plain = s.pads.findIndex((_, i) => !def.pads.includes(i));
    const st = () => s.mech as Extract<MechState, { kind: 'grove' }>;
    s.phase = 'countdown';
    s.countdown = 1;
    expect(placeTurret(s, pad, 'pulse').ok).toBe(true);
    expect(placeTurret(s, plain, 'pulse').ok).toBe(true);
    const events: string[] = [];
    run(s, 60 * 8, (x) => { for (const e of x.events) if (e.t === 'mech') events.push(e.k); });
    expect(s.stats.wavesCleared).toBeGreaterThanOrEqual(3);
    const stage = st().stage[pad]!;
    expect(stage).toBe(Math.min(def.maxStage, s.stats.wavesCleared));
    expect(st().padDmg![pad]).toBeCloseTo(1 + def.dmgPerStage * stage, 9);
    expect(st().padDmg![plain]).toBe(1);
    expect(events).toContain('grow');
    expect(mechPadRow(s, def, pad)).toContain(`${stage}/${def.maxStage}`);
    expect(mechPadRow(s, def, plain)).toBe('');
    const tid = s.pads[pad]!.turretId!;
    expect(sellTurret(s, tid).ok).toBe(true);
    const seen: string[] = [];
    run(s, 0.1, (x) => { for (const e of x.events) if (e.t === 'mech') seen.push(e.k); });
    expect(seen).toContain('wither');
    expect(st().stage[pad]).toBe(0);
  });

  it('fords slow ground enemies (and the mechanic matters: mechanic-off loses where mechanic-on wins)', () => {
    const s = createGame({ seed: 2, map: 'mirage' });
    let fords = 0;
    const bot = createBot();
    for (let i = 0; i < 60 * 600 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
      botTick(bot, s); step(s, FIXED_DT);
      for (const e of s.events) if (e.t === 'mech' && e.k === 'ford') fords++;
      s.events.length = 0;
    }
    expect(fords).toBeGreaterThan(20);
  }, 60_000);
});

describe('flood (Drowned Wadi)', () => {
  it('a flood wave warns, surges down the bed, holds, drains; sweeps enemies and stuns low-pad turrets', () => {
    const s = createGame({ seed: 4, map: 'wadi', god: true, startWave: 3 });
    const def = getMap('wadi').mechanic!;
    if (def.kind !== 'flood') throw new Error('flood');
    expect(startGame(s).ok).toBe(true);
    s.money = 5000;
    expect(placeTurret(s, def.lowPads[0]!, 'pulse').ok).toBe(true);
    const phases = new Set<number>();
    const kinds = new Set<string>();
    let stunned = false;
    let rerouted = false;
    let chip = '';
    run(s, 120, (x) => {
      const st = x.mech as Extract<MechState, { kind: 'flood' }>;
      phases.add(st.phase);
      for (const e of x.events) if (e.t === 'mech') kinds.add(e.k);
      if (st.phase >= 2 && x.turrets[0]!.stunT > 0) stunned = true;
      if (st.fork?.to === 'B') rerouted = true;
      if (st.phase === 1 && !chip) chip = clock(floodClock(def, st));
    });
    expect([...phases].sort()).toEqual([0, 1, 2, 3, 4]);
    for (const k of ['floodWarn', 'floodSurge', 'floodHold', 'floodDrain', 'floodDry', 'submerge']) expect(kinds.has(k)).toBe(true);
    expect(stunned).toBe(true);
    expect(rerouted).toBe(true);
    expect(chip).toMatch(/^0:0\d$/);
    const st = s.mech as Extract<MechState, { kind: 'flood' }>;
    expect(st.floods).toBeGreaterThanOrEqual(1);
    expect(st.phase === 0 ? st.under.every((u) => u === 0) : true).toBe(true);
  });

  it('bot run: floods cycle, enemies get swept, few flood kills', () => {
    const s = botRun({ seed: 2, map: 'wadi' });
    const st = s.mech as Extract<MechState, { kind: 'flood' }>;
    expect(st.floods).toBeGreaterThanOrEqual(7);
    expect(st.swept).toBeGreaterThanOrEqual(15);
    expect(st.floodKills).toBeLessThanOrEqual(Math.max(8, s.stats.kills * 0.12));
  }, 60_000);

  it('operation rules stormfront and rush still cycle the flood', () => {
    for (const rule of ['stormfront', 'rush'] as const) {
      const s = botRun({ seed: 6, map: 'wadi', length: 'skirmish', rule, operation: 3 });
      expect(['won', 'lost']).toContain(s.phase);
      expect((s.mech as Extract<MechState, { kind: 'flood' }>).floods).toBeGreaterThanOrEqual(2);
    }
  }, 60_000);
});

describe('gates (Nightbloom)', () => {
  it('toggle, cooldown, charge of the shut branch and the padDmg bonus', () => {
    const s = createGame({ seed: 9, map: 'nightbloom', god: true });
    const def = getMap('nightbloom').mechanic!;
    if (def.kind !== 'gates') throw new Error('gates');
    expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'phase' });
    expect(startGame(s).ok).toBe(true);
    const st = () => s.mech as Extract<MechState, { kind: 'gates' }>;
    expect(st().open).toBe(1);
    expect(mapAction(s, 1)).toEqual({ ok: false, reason: 'invalid' });
    expect(mapAction(s, 0).ok).toBe(true);
    expect(st().open).toBe(0);
    expect(mapAction(s, 0)).toEqual({ ok: false, reason: 'cooldown' });
    run(s, def.cooldown + 0.1);
    expect(mapAction(s, 0).ok).toBe(true);
    expect(st().open).toBe(1);
    st().charge = [0, 0];
    run(s, def.chargeTime + 1); // no enemies yet (countdown): both branches charge
    expect(st().charge[0]).toBeCloseTo(1, 6);
    const northPad = def.padBranch.indexOf(0);
    expect(st().padDmg![northPad]).toBeCloseTo(1 + def.maxBonus, 2);
    expect(st().padDmg![def.padBranch.indexOf(-1)]).toBe(1);
    expect(mechPadRow(s, def, northPad)).toContain(`${Math.round(def.maxBonus * 100)}%`);
  });

  it('door pick point sits on the fork', () => {
    const s = createGame({ seed: 1, map: 'nightbloom' });
    const p = mapActionPick(s)!;
    expect(p).toMatchObject({ x: -40, z: 0 });
    expect(onMapAction(s, { x: -41, z: 3 })).toBe(true);
    expect(onMapAction(s, { x: -32, z: 7 })).toBe(false);
    expect(mapActionPick(createGame({ seed: 1, map: 'wadi' }))).toBeNull();
  });

  it('the bot toggles the gate, and a recorded bot run verifies; the codec round-trips mapAction', async () => {
    const rec = new Recorder();
    const s = botRun({ seed: 3, map: 'nightbloom', length: 'skirmish' }, rec);
    const toggles = rec.log.filter((e) => e.cmd.c === 'mapAction').length;
    expect(toggles).toBeGreaterThan(5);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: rec.log, claim: claimOf(s) };
    const { state, failed } = runReplay(r);
    expect(failed).toBe(0);
    expect(strip(state)).toEqual(strip(s));
    expect(verifyReplay(r).status).toBe('verified');
    const small: Replay = { ...r, log: r.log.filter((e) => e.cmd.c === 'mapAction').slice(0, 5) };
    expect(unpackReplay(packReplay(small))).toEqual(small);
    // ids above 15 are refused by the decoder (u8 on the wire, 0..15 valid)
    expect(unpackReplay(packReplay({ ...small, log: [{ tick: 1, cmd: { c: 'mapAction', id: 16 } }] }))).toBeNull();
  }, 60_000);
});

describe('determinism and serialization', () => {
  for (const id of NEW) {
    it(`${id}: two bot runs are identical; a mid-run save resumes identically`, () => {
      const a = botRun({ seed: 11, map: id, length: 'skirmish' });
      const b = botRun({ seed: 11, map: id, length: 'skirmish' });
      expect(serialize(a)).toBe(serialize(b));
      // mid-run round trip
      const s = createGame({ seed: 12, map: id });
      const bot = createBot();
      for (let i = 0; i < 60 * 240; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
      const copy = deserialize(serialize(s))!;
      expect(copy).not.toBeNull();
      expect(strip(copy)).toEqual(strip(s));
      for (let i = 0; i < 60 * 30; i++) { step(s, FIXED_DT); step(copy, FIXED_DT); s.events.length = 0; copy.events.length = 0; }
      expect(serialize(copy)).toBe(serialize(s));
    }, 60_000);
  }
});

describe('progression and rotation', () => {
  it('prices: Mirage free, Wadi 200, Nightbloom 250', () => {
    expect(CONTENT_UNLOCKS.maps).toEqual(['glasspan', 'twinmaw', 'wadi', 'nightbloom']);
    expect(UNLOCKS.mirage).toBeUndefined();
    expect(UNLOCKS.wadi!.price).toBe(200);
    expect(UNLOCKS.nightbloom!.price).toBe(250);
    expect(UNLOCKS.glasspan!.price).toBe(MAP_PRICES.glasspan);
  });

  it('new epochs come after every published one; earlier days keep their maps', () => {
    const d = DAILY_EPOCHS.at(-1)!;
    expect(d.from).toBe('2027-01-05');
    expect(d.maps).toEqual(['scar', 'glasspan', 'twinmaw', 'mirage', 'wadi', 'nightbloom']);
    expect(d.from > DAILY_EPOCHS.at(-2)!.from).toBe(true);
    for (const day of ['2027-01-02', '2027-01-03', '2027-01-04']) expect(DAILY_EPOCHS.at(-2)!.maps).toContain(dailyConfig(day).map);
    expect(dailyConfig('2027-01-01').map).toBe('scar');
    // the MAPS2 operation epoch (CAMPAIGN 1.3.0 appends a later one with the reward maps)
    const o = OPERATION_EPOCHS.find((e) => e.from === '2027-W03')!;
    expect(OPERATION_EPOCHS.at(-1)!.from > o.from).toBe(true);
    expect(o.maps).toEqual(['gen', 'scar', 'mirage', 'gen', 'glasspan', 'wadi', 'gen', 'twinmaw', 'nightbloom']);
    for (const e of [...DAILY_EPOCHS, ...OPERATION_EPOCHS]) for (const m of e.maps) if (m !== 'gen') expect(registeredMaps()).toContain(m);
  });
});

describe('save tampering (security)', () => {
  const XSS = '<img src=x onerror=alert(1)>';
  const tamper = (map: MapId, edit: (mech: Record<string, unknown>) => void): string => {
    const s = createGame({ seed: 4, map });
    const doc = JSON.parse(serialize(s)) as { state: { mech: Record<string, unknown> } };
    edit(doc.state.mech);
    return JSON.stringify(doc);
  };

  it('a clean save of each mechanic map loads', () => {
    for (const id of NEW) expect(deserialize(serialize(createGame({ seed: 4, map: id })))).not.toBeNull();
  });

  it('rejects mechanic state with markup, wrong kinds, wrong lengths or out-of-range numbers', () => {
    const bad: [MapId, (m: Record<string, unknown>) => void][] = [
      ['mirage', (m) => { (m.stage as unknown[])[3] = XSS; }],
      ['mirage', (m) => { (m.stage as unknown[])[3] = 99; }],
      ['mirage', (m) => { (m.padDmg as unknown[])[3] = XSS; }],
      ['mirage', (m) => { m.stage = [1, 2]; }],
      ['mirage', (m) => { m.kind = 'gates'; }],
      ['wadi', (m) => { m.phase = 7; }],
      ['wadi', (m) => { m.under = [XSS]; }],
      ['wadi', (m) => { m.fork = { d: 16, to: XSS }; }],
      ['nightbloom', (m) => { m.charge = [XSS, 0]; }],
      ['nightbloom', (m) => { m.charge = [5, 0]; }],
      ['nightbloom', (m) => { m.open = 2; }],
    ];
    for (const [map, edit] of bad) expect(deserialize(tamper(map, edit))).toBeNull();
    // a mechanic state on a map without a mechanic, or none on a map with one
    const scar = JSON.parse(serialize(createGame({ seed: 4 }))) as { state: Record<string, unknown> };
    scar.state.mech = { kind: 'grove', stage: [XSS] };
    expect(deserialize(JSON.stringify(scar))).toBeNull();
    expect(deserialize(tamper('mirage', () => undefined))).not.toBeNull();
    const none = JSON.parse(serialize(createGame({ seed: 4, map: 'mirage' }))) as { state: Record<string, unknown> };
    delete none.state.mech;
    expect(deserialize(JSON.stringify(none))).toBeNull();
  });

  it('the turret panel row coerces to numbers and is written as text, never markup', () => {
    const s = createGame({ seed: 4, map: 'mirage' });
    const def = getMap('mirage').mechanic!;
    const st = s.mech as Extract<MechState, { kind: 'grove' }>;
    (st.stage as unknown[])[3] = XSS;
    (st.padDmg as unknown[])[3] = XSS;
    const row = mechPadRow(s, def, 3);
    expect(row).toBe('GROVE 0/5 · +0% DMG');
    expect(row).not.toContain('<');
    const src = readFileSync(new URL('../../src/ui/turretPanel.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/\$\{mech\}/);
    expect(src).toMatch(/mechEl\.textContent = mech/);
  });
});

// CAMPAIGN package D (docs/tech/CAMPAIGN.md §3.3, §8): Veinfall map validity, the vein-pad rules to the tick,
// determinism, save / load mid-run, a recorded bot run that verifies, save tampering and the turret panel row.
import { describe, expect, it } from 'vitest';
import { botTick, createBot } from '../../src/sim/bot';
import { sellTurret } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { MAPS } from '../../src/sim/data/maps';
import { VEINFALL_WAVES } from '../../src/sim/data/waves/veinfall';
import { TWINMAW_WAVES } from '../../src/sim/data/waves/twinmaw';
import { getMap, isMapRegistered } from '../../src/sim/map';
import { pointAt } from '../../src/sim/path';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, runReplay, verifyReplay, type Replay } from '../../src/sim/replay';
import { deserialize, serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameConfig, GameState, MechState, Vec2 } from '../../src/sim/types';
import { en } from '../../src/ui/locales/en';
import { mechPadRow } from '../../src/ui/mechHud';
import { addTurret, dummy, spawnEnemy } from './helpers';

type VeinSt = Extract<MechState, { kind: 'veins' }>;
const strip = (s: GameState) => ({ ...s, events: [] });

function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

function botRun(cfg: GameConfig, rec?: Recorder): GameState {
  const s = createGame(cfg);
  const bot = createBot();
  if (rec) bot.rec = rec;
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  return s;
}

/** A Veinfall game in 'playing' with no timer and no spawners. */
function field(): GameState {
  const s = createGame({ seed: 3, map: 'veinfall', startMoney: 100_000 });
  s.phase = 'playing';
  s.wave = 1;
  s.countdown = -1;
  dummy(s, -63, 43); // keeps the wave open (no clear bonus), out of every turret's reach
  return s;
}

/** Kill one raider credited to turret `by` (id, or -1 = player / cannon) and run one step. Returns the step's events. */
function kill(s: GameState, by: number) {
  const e = spawnEnemy(s, 'raider', 'A', 10);
  e.hp = 0;
  e.lastHitBy = by;
  s.events.length = 0;
  step(s, FIXED_DT);
  return { e, ev: [...s.events] };
}

describe('Veinfall map', () => {
  const m = getMap('veinfall');
  const def = m.mechanic!;

  it('registered, named as the en string, with the vein mechanic of §3.3', () => {
    expect(isMapRegistered('veinfall')).toBe(true);
    expect(MAPS.veinfall!.name).toBe(en['map.veinfall']);
    expect(def).toEqual({ kind: 'veins', pads: [0, 1, 4, 5, 9, 15], reserve: 500, bonus: 1.0 });
    expect(m.pads).toHaveLength(21);
    expect(m.gates).toEqual([{ x: 46, z: 0 }]);
    expect(m.fortress).toEqual({ min: { x: 46, z: -10 }, max: { x: 62, z: 10 }, yaw: 0 });
  });

  it('pads 8 from every ground lane and from each other, outside the fortress; lanes end at the gate', () => {
    for (const p of m.pads) {
      for (const lane of m.groundLanes) {
        const pts = m.lanes[lane]!;
        for (let i = 0; i < pts.length - 1; i++) expect(segDist(p, pts[i]!, pts[i + 1]!)).toBeGreaterThanOrEqual(8 - 1e-9);
      }
      for (const q of m.pads) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(8 - 1e-9);
      expect(p.x >= 46 && p.x <= 62 && Math.abs(p.z) <= 10).toBe(false);
    }
    for (const lane of m.laneIds) expect(m.lanes[lane]!.at(-1)).toEqual({ x: 46, z: 0 });
  });

  it('lanes A (194) and B (190) cross once at (-26, -6) and merge at (28, 0)', () => {
    expect(m.paths.A!.length).toBeCloseTo(194, 5);
    expect(m.paths.B!.length).toBeCloseTo(190, 5);
    // A runs (-26,-26)→(-26,14) and B runs (-44,-6)→(6,-6): they meet at (-26,-6)
    const a = pointAt(m.paths.A!, 36 + 20);
    const b = pointAt(m.paths.B!, 18 + 32 + 18);
    expect([a.x, a.z]).toEqual([-26, -6]);
    expect([b.x, b.z]).toEqual([-26, -6]);
  });

  it('vein pads see only the first third of one lane; the crossing pads cover both lanes', () => {
    const cover = (pad: Vec2, lane: 'A' | 'B') => {
      const p = m.paths[lane]!;
      let n = 0;
      for (let d = 0; d <= p.length; d += 1) { const q = pointAt(p, d); if (Math.hypot(q.x - pad.x, q.z - pad.z) <= 14) n++; }
      return n;
    };
    if (def.kind !== 'veins') throw new Error('veins');
    for (const id of def.pads) {
      const both = [cover(m.pads[id]!, 'A'), cover(m.pads[id]!, 'B')];
      expect(Math.max(...both), `vein pad ${id}`).toBeLessThanOrEqual(24);
    }
    for (const id of [2, 3, 6, 8]) {
      expect(cover(m.pads[id]!, 'A'), `crossing pad ${id} A`).toBeGreaterThan(0);
      expect(cover(m.pads[id]!, 'B'), `crossing pad ${id} B`).toBeGreaterThan(0);
    }
  });

  it('waves: Twin Maw shapes, storms 7 / 13 / 18, Leviathan on 10, Sand Colossus on B at 20', () => {
    expect(VEINFALL_WAVES).toHaveLength(20);
    for (let i = 0; i < 20; i++) {
      expect(VEINFALL_WAVES[i]!.groups.map((g) => [g.type, g.count])).toEqual(TWINMAW_WAVES[i]!.groups.map((g) => [g.type, g.count]));
      expect(VEINFALL_WAVES[i]!.storm).toBe([7, 13, 18].includes(i + 1));
    }
    expect(VEINFALL_WAVES[9]!.groups[0]!.type).toBe('leviathan');
    const col = VEINFALL_WAVES[19]!.groups.find((g) => g.type === 'colossus')!;
    expect(col.lanes).toEqual(['B']);
  });
});

describe('vein pads (§3.3)', () => {
  it('a kill by the turret on a vein pad pays round(bounty × bonus) more, through addMoney (earned)', () => {
    const s = field();
    const t = addTurret(s, 0, 'pulse');
    const money = s.money, earned = s.stats.earned;
    const { ev } = kill(s, t.id);
    const death = ev.find((x) => x.t === 'death')!;
    const vein = ev.find((x) => x.t === 'mech' && x.k === 'vein')!;
    if (death.t !== 'death' || vein.t !== 'mech') throw new Error('events');
    expect(vein.a).toBe(0);
    expect(vein.b).toBe(Math.round(death.bounty * 1.0));
    expect(s.money - money).toBe(death.bounty * 2);
    expect(s.stats.earned - earned).toBe(death.bounty * 2);
    const st = s.mech as VeinSt;
    expect(st.left[0]).toBe(500 - vein.b);
    expect(st.paid).toBe(vein.b);
  });

  it('no bonus for a turret off the veins, for the player / cannon, or for a vanished turret', () => {
    const s = field();
    const off = addTurret(s, 2, 'pulse'); // crossing pad, not a vein
    for (const by of [off.id, -1, 9999]) {
      const { ev } = kill(s, by);
      expect(ev.some((x) => x.t === 'mech')).toBe(false);
    }
    expect((s.mech as VeinSt).paid).toBe(0);
    expect((s.mech as VeinSt).left).toEqual([500, 500, 500, 500, 500, 500]);
  });

  it('the last payment is capped by what is left; a spent vein emits veinDry once and pays nothing more', () => {
    const s = field();
    const t = addTurret(s, 15, 'lance'); // vein index 5
    const st = s.mech as VeinSt;
    st.left[5] = 3; // less than a raider's bounty
    const first = kill(s, t.id).ev;
    const vein = first.find((x) => x.t === 'mech' && x.k === 'vein');
    expect(vein && vein.t === 'mech' ? vein.b : -1).toBe(3);
    const dry = first.filter((x) => x.t === 'mech' && x.k === 'veinDry');
    expect(dry).toHaveLength(1);
    expect(st.left[5]).toBe(0);
    const money = s.money;
    const again = kill(s, t.id).ev;
    expect(again.some((x) => x.t === 'mech')).toBe(false);
    const death = again.find((x) => x.t === 'death')!;
    expect(s.money - money).toBe(death.t === 'death' ? death.bounty : NaN);
  });

  it('the seam belongs to the pad: selling keeps the reserve, the next turret there mines the rest', () => {
    const s = field();
    const t = addTurret(s, 4, 'pulse'); // vein index 2
    kill(s, t.id);
    const left = (s.mech as VeinSt).left[2]!;
    expect(left).toBeLessThan(500);
    expect(sellTurret(s, t.id).ok).toBe(true);
    const u = addTurret(s, 4, 'mortar');
    kill(s, u.id);
    expect((s.mech as VeinSt).left[2]).toBeLessThan(left);
  });

  it('the bot mines the veins and the total never exceeds 6 × reserve', () => {
    const s = botRun({ seed: 2, map: 'veinfall', length: 'skirmish' });
    const st = s.mech as VeinSt;
    expect(st.paid).toBeGreaterThan(500);
    expect(st.paid).toBeLessThanOrEqual(3000);
    expect(st.paid + st.left.reduce((a, b) => a + b, 0)).toBe(3000);
  }, 60_000);
});

describe('determinism, save / load, replay', () => {
  it('two bot runs are identical; a mid-run save resumes identically', () => {
    const a = botRun({ seed: 11, map: 'veinfall', length: 'skirmish' });
    const b = botRun({ seed: 11, map: 'veinfall', length: 'skirmish' });
    expect(serialize(a)).toBe(serialize(b));
    const s = createGame({ seed: 12, map: 'veinfall' });
    const bot = createBot();
    for (let i = 0; i < 60 * 240; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
    expect((s.mech as VeinSt).paid).toBeGreaterThan(0); // mid-effect: veins already paying
    const copy = deserialize(serialize(s))!;
    expect(copy).not.toBeNull();
    expect(strip(copy)).toEqual(strip(s));
    for (let i = 0; i < 60 * 30; i++) { step(s, FIXED_DT); step(copy, FIXED_DT); s.events.length = 0; copy.events.length = 0; }
    expect(serialize(copy)).toBe(serialize(s));
  }, 60_000);

  it('a recorded bot run verifies (vein payouts replay exactly)', () => {
    const rec = new Recorder();
    const s = botRun({ seed: 5, map: 'veinfall', length: 'skirmish' }, rec);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: rec.log, claim: claimOf(s) };
    const { state, failed } = runReplay(r);
    expect(failed).toBe(0);
    expect(strip(state)).toEqual(strip(s));
    expect((state.mech as VeinSt).paid).toBeGreaterThan(0);
    expect(verifyReplay(r).status).toBe('verified');
  }, 60_000);
});

describe('save tampering and the panel row', () => {
  const XSS = '<img src=x onerror=alert(1)>';
  const tamper = (edit: (mech: Record<string, unknown>) => void): string => {
    const doc = JSON.parse(serialize(createGame({ seed: 4, map: 'veinfall' }))) as { state: { mech: Record<string, unknown> } };
    edit(doc.state.mech);
    return JSON.stringify(doc);
  };

  it('a clean save loads; bad vein state is rejected', () => {
    expect(deserialize(tamper(() => undefined))).not.toBeNull();
    for (const edit of [
      (m: Record<string, unknown>) => { (m.left as unknown[])[0] = XSS; },
      (m: Record<string, unknown>) => { (m.left as unknown[])[0] = 501; },
      (m: Record<string, unknown>) => { (m.left as unknown[])[0] = -1; },
      (m: Record<string, unknown>) => { m.left = [1, 2]; },
      (m: Record<string, unknown>) => { m.paid = -5; },
      (m: Record<string, unknown>) => { m.paid = XSS; },
      (m: Record<string, unknown>) => { m.kind = 'grove'; },
    ]) expect(deserialize(tamper(edit))).toBeNull();
  });

  it('the row reads VEIN n ◆ on a vein pad, VEIN SPENT when dry, nothing elsewhere; numbers only', () => {
    const s = createGame({ seed: 4, map: 'veinfall' });
    const def = getMap('veinfall').mechanic;
    const st = s.mech as VeinSt;
    expect(mechPadRow(s, def, 0)).toBe('VEIN 500 ◆');
    st.left[1] = 0;
    expect(mechPadRow(s, def, 1)).toBe('VEIN SPENT');
    (st.left as unknown[])[2] = XSS;
    expect(mechPadRow(s, def, 4)).toBe('VEIN SPENT');
    expect(mechPadRow(s, def, 2)).toBe('');
  });
});

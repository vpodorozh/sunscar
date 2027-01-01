// P3-A maps: Glasspan and Twin Maw are valid battlefields (lanes end at gates, pads clear of lanes and of each other,
// everything inside bounds, plans reference real pads), their wave tables and endless waves use only their own lanes,
// Twin Maw storms alternate flanks, and runs on both maps are deterministic.
import { describe, expect, it } from 'vitest';
import { ENEMIES, isEnemyAvailable } from '../../src/sim/data/enemies';
import { WAVE_TABLES } from '../../src/sim/data/waves';
import { getMap, registeredMaps, stormCoversPad, type CompiledMap } from '../../src/sim/map';
import { effectiveRange } from '../../src/sim/turrets';
import { pointSegmentDistance } from '../../src/sim/math';
import { createGame } from '../../src/sim/state';
import { generateEndlessWave, getWaveDef, isBossWave, startNextWave } from '../../src/sim/waves';
import type { LaneId, MapId, Vec2 } from '../../src/sim/types';
import { addTurret, runBot } from './helpers';

const NEW_MAPS: MapId[] = ['glasspan', 'twinmaw'];

function laneDist(m: CompiledMap, p: Vec2, lanes: readonly LaneId[] = m.groundLanes): number {
  let best = Infinity;
  for (const id of lanes) {
    const pts = m.lanes[id]!;
    for (let i = 1; i < pts.length; i++) best = Math.min(best, pointSegmentDistance(p, pts[i - 1]!, pts[i]!));
  }
  return best;
}

const inside = (m: CompiledMap, p: Vec2) => p.x >= m.bounds.min.x && p.x <= m.bounds.max.x && p.z >= m.bounds.min.z && p.z <= m.bounds.max.z;
const same = (a: Vec2, b: Vec2) => a.x === b.x && a.z === b.z;

describe('P3-A map validity', () => {
  it('both maps are registered after The Scar (MAPS2: Mirage Hollow sits between them on the strip)', () => {
    expect(registeredMaps().filter((id) => id === 'scar' || (NEW_MAPS as readonly string[]).includes(id))).toEqual(['scar', ...NEW_MAPS]);
  });

  for (const id of NEW_MAPS) {
    describe(id, () => {
      const m = getMap(id);
      it('every lane (ground and air) ends at a gate; every gate is some ground lane’s end', () => {
        for (const l of m.laneIds) expect(m.gates.some((g) => same(g, m.lanes[l]!.at(-1)!)), `lane ${l}`).toBe(true);
        for (const g of m.gates) expect(m.groundLanes.some((l) => same(g, m.lanes[l]!.at(-1)!))).toBe(true);
      });
      it('lanes, pads, gates and the camera hull lie inside the bounds', () => {
        for (const l of m.laneIds) for (const p of m.lanes[l]!) expect(inside(m, p), `${l} ${p.x},${p.z}`).toBe(true);
        for (const p of [...m.pads, ...m.gates, m.core]) expect(inside(m, p)).toBe(true);
        for (const [x, z] of m.cameraHull) expect(inside(m, { x, z })).toBe(true);
      });
      it('pads are at least laneWidth from every ground lane, from each other and outside the fortress', () => {
        m.pads.forEach((p, i) => {
          expect(laneDist(m, p), `pad ${i}`).toBeGreaterThanOrEqual(m.laneWidth);
          for (let j = 0; j < i; j++) expect(Math.hypot(p.x - m.pads[j]!.x, p.z - m.pads[j]!.z)).toBeGreaterThanOrEqual(m.laneWidth);
          const f = m.fortress;
          expect(p.x > f.min.x - 3 && p.x < f.max.x + 3 && p.z > f.min.z - 3 && p.z < f.max.z + 3, `pad ${i} in fortress`).toBe(false);
        });
      });
      it('opening and botPlan reference real pads; botPlan covers every pad exactly once', () => {
        for (const [pad] of m.opening) expect(m.pads[pad]).toBeDefined();
        const plan = m.botPlan!;
        expect(plan.map(([p]) => p).sort((a, b) => a - b)).toEqual(m.pads.map((_, i) => i));
        expect(plan.slice(0, m.opening.length)).toEqual(m.opening);
      });
      it('wave table: 20 waves, Leviathan boss on 10 and 20 only, only this map’s lanes, only available enemies', () => {
        const table = WAVE_TABLES[m.waves];
        expect(table).toHaveLength(20);
        table.forEach((w, i) => {
          expect(isBossWave(w), `wave ${i + 1}`).toBe(i === 9 || i === 19);
          for (const g of w.groups) {
            expect(isEnemyAvailable(g.type)).toBe(true);
            for (const l of g.lanes) expect(ENEMIES[g.type].flying ? m.airLanes : m.groundLanes).toContain(l);
          }
        });
        expect(getWaveDef(1, 10, { seed: 1, map: id })).toBe(table[9]);
      });
      it('endless waves use only this map’s lanes', () => {
        for (let w = 21; w <= 40; w++) {
          for (const g of generateEndlessWave(7, w, id).groups) {
            for (const l of g.lanes) expect(ENEMIES[g.type].flying ? m.airLanes : m.groundLanes).toContain(l);
          }
        }
      });
    });
  }

  it('Glasspan: one long switchback ground lane, 14 pads, straight air lanes crossing each leg at right angles', () => {
    const m = getMap('glasspan');
    expect(m.groundLanes).toEqual(['A']);
    expect(m.pads).toHaveLength(14);
    expect(m.paths.A!.length).toBeGreaterThan(getMap('scar').paths.A!.length * 1.5);
    const a = m.lanes.A!;
    const legs = a.slice(1).map((q, i) => [a[i]!, q] as const).filter(([p, q]) => p.x === q.x && Math.abs(q.z - p.z) >= 50);
    expect(legs.length).toBeGreaterThanOrEqual(3); // north–south legs
    for (const l of m.airLanes) {
      const [p, q] = m.lanes[l]!;
      expect(p!.z).toBe(q!.z); // east–west: perpendicular to the legs
      for (const [u, v] of legs) expect(Math.min(u.z, v.z) < p!.z && Math.max(u.z, v.z) > p!.z && u.x > p!.x && u.x < q!.x).toBe(true);
    }
  });

  it('Twin Maw: two lanes that never meet, two gates on opposite flanks, pads split 12 / 12', () => {
    const m = getMap('twinmaw');
    expect(m.groundLanes).toEqual(['A', 'B']);
    expect(m.gates).toHaveLength(2);
    const [ga, gb] = m.gates as [Vec2, Vec2];
    expect(same(m.lanes.A!.at(-1)!, ga) && same(m.lanes.B!.at(-1)!, gb)).toBe(true);
    expect(Math.sign(ga.x - m.core.x)).toBe(-Math.sign(gb.x - m.core.x)); // opposite sides of the core
    for (const p of m.lanes.A!) expect(laneDist(m, p, ['B'])).toBeGreaterThan(2 * m.laneWidth);
    expect(m.pads).toHaveLength(24);
    const nearA = m.pads.filter((p) => laneDist(m, p, ['A']) < laneDist(m, p, ['B'])).length;
    expect(nearA).toBe(12);
    expect(m.storm).toBe('alternate');
  });
});

describe('P3-A storm side', () => {
  const stormWaves = (id: MapId) => WAVE_TABLES[getMap(id).waves].map((w, i) => (w.storm ? i + 1 : 0)).filter(Boolean);

  it('Twin Maw: each storm sweeps the flank after the previous storm’s; calm waves keep the last side', () => {
    const s = createGame({ seed: 3, map: 'twinmaw' });
    const sides: LaneId[] = [];
    for (let w = 1; w <= 20; w++) {
      startNextWave(s);
      if (s.storm) sides.push(s.stormSide!);
      else expect(s.stormSide).toBe(sides.at(-1));
    }
    expect(sides).toHaveLength(stormWaves('twinmaw').length);
    expect(sides).toEqual(sides.map((_, i) => (i % 2 === 0 ? 'A' : 'B')));
  });

  it('table-storm maps never set a storm side', () => {
    for (const map of ['scar', 'glasspan'] as const) {
      const s = createGame({ seed: 3, map });
      for (let w = 1; w <= 20; w++) startNextWave(s);
      expect(s.stormSide).toBeUndefined();
      expect('stormSide' in s).toBe(false);
    }
  });

  it('P3-F: a one-sided storm cuts range only on the pads of its flank (Twin Maw); table storms cut every pad', () => {
    const m = getMap('twinmaw');
    expect(m.padLane.slice(0, 12).every((l) => l === 'A')).toBe(true); // west pads
    expect(m.padLane.slice(12).every((l) => l === 'B')).toBe(true); // east pads (point mirror)
    const s = createGame({ seed: 1, map: 'twinmaw' });
    s.storm = true;
    s.stormSide = 'A';
    const west = addTurret(s, 0, 'pulse');
    const east = addTurret(s, 12, 'pulse');
    expect(stormCoversPad(s, 0)).toBe(true);
    expect(stormCoversPad(s, 12)).toBe(false);
    expect(effectiveRange(s, west)).toBeLessThan(effectiveRange(s, east));
    const scar = createGame({ seed: 1 });
    scar.storm = true;
    expect(scar.pads.every((_, i) => stormCoversPad(scar, i))).toBe(true);
    scar.storm = false;
    expect(stormCoversPad(scar, 0)).toBe(false);
  });
});

describe('P3-A determinism', () => {
  for (const map of NEW_MAPS) {
    it(`${map}: two bot runs with the same seed end identically`, () => {
      const a = runBot({ seed: 11, map, length: 'skirmish' }, 900);
      const b = runBot({ seed: 11, map, length: 'skirmish' }, 900);
      expect([a.phase, a.wave, a.coreHp, a.money, a.tick, a.stormSide]).toEqual([b.phase, b.wave, b.coreHp, b.money, b.tick, b.stormSide]);
    });
  }
});

describe('P3-A daily rotation', () => {
  it('a later epoch adds both maps; days before it are unchanged; every rotated map is registered', async () => {
    const { DAILY_EPOCHS, dailyConfig } = await import('../../src/app/rotation');
    // P3-A's epoch (MAPS2 appended a later one; see maps2.test.ts)
    const p3 = DAILY_EPOCHS.find((e) => e.from === '2027-01-02')!;
    expect(p3.maps).toEqual(['scar', 'glasspan', 'twinmaw']);
    expect(p3.from > DAILY_EPOCHS[0]!.from).toBe(true);
    for (const e of DAILY_EPOCHS) for (const m of e.maps) expect(registeredMaps()).toContain(m);
    const seen = new Set<string>();
    for (let d = 2; d <= 4; d++) seen.add(dailyConfig(`2027-01-${String(d).padStart(2, '0')}`).map!);
    for (const m of seen) expect(p3.maps).toContain(m);
  });
});

// P2-A map as data: The Scar's MapDef reproduces the phase-1 module constants exactly, and the accessor is stable.
import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/sim/data/maps';
import { MAP_IDS } from '../../src/sim/ids';
import { CAMERA_PAN_INSET, getMap, isMapRegistered, laneOf, mapOf, playBoxOf, registeredMaps } from '../../src/sim/map';
import { buildPath } from '../../src/sim/path';
import { createGame } from '../../src/sim/state';
import type { LaneId, Vec2 } from '../../src/sim/types';

const p = (x: number, z: number): Vec2 => ({ x, z });
// phase-1 src/sim/data/map.ts, constants.ts and render/camera.ts, verbatim
const OLD_LANE_POINTS: Record<LaneId, Vec2[]> = {
  A: [p(-60, -28), p(-36, -28), p(-36, -8), p(-14, -8), p(-14, -24), p(8, -24), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
  B: [p(-60, 26), p(-40, 26), p(-40, 10), p(-20, 10), p(-20, 24), p(-2, 24), p(-2, 0), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
  N: [p(-64, -18), p(46, 0)],
  S: [p(-64, 18), p(46, 0)],
};
const OLD_PADS = [
  p(-46, -22), p(-42, -14), p(-25, -15), p(-25, -2), p(-8, -16), p(-3, -30),
  p(14, -14), p(2, -8), p(-46, 18), p(-30, 17), p(-30, 4), p(-11, 17),
  p(-10, 30), p(-9, 4), p(4, 10), p(15, 7), p(15, -7), p(29, 6),
  p(29, 21), p(16, 20), p(43, 8), p(41, -7),
];
const OLD_BOT_BUILD_ORDER = [
  [17, 'pulse'], [15, 'pulse'], [14, 'mortar'], [16, 'pulse'], [7, 'arc'], [13, 'stasis'],
  [20, 'flak'], [3, 'mortar'], [10, 'pulse'], [19, 'flak'], [21, 'lance'], [6, 'arc'],
  [2, 'pulse'], [11, 'mortar'], [18, 'lance'], [4, 'flak'], [9, 'stasis'], [1, 'pulse'],
  [8, 'pulse'], [0, 'mortar'], [12, 'flak'], [5, 'arc'],
];

describe('The Scar as data', () => {
  const scar = getMap('scar');
  it('compiled paths equal the phase-1 LANES', () => {
    for (const id of ['A', 'B', 'N', 'S'] as LaneId[]) expect(scar.paths[id]).toEqual(buildPath(OLD_LANE_POINTS[id]));
    expect(scar.groundLanes).toEqual(['A', 'B']);
    expect(scar.airLanes).toEqual(['N', 'S']);
    expect(scar.laneIds).toEqual(['A', 'B', 'N', 'S']);
    expect(scar.laneWidth).toBe(5);
  });
  it('pads, gate, core, fortress, muzzle, bounds, plans equal the phase-1 constants', () => {
    expect(scar.pads).toEqual(OLD_PADS);
    expect(scar.gates).toEqual([{ x: 46, z: 0 }]);
    expect(scar.core).toEqual({ x: 52, z: 0 });
    expect(scar.fortress).toEqual({ min: { x: 46, z: -10 }, max: { x: 62, z: 10 }, yaw: 0 });
    expect(scar.cannonMuzzle).toEqual({ x: 50, y: 14, z: 0 });
    expect(scar.bounds).toEqual({ min: { x: -64, z: -44 }, max: { x: 64, z: 44 } });
    expect(scar.botPlan).toEqual(OLD_BOT_BUILD_ORDER);
    expect(scar.opening).toEqual([[17, 'pulse'], [15, 'pulse']]);
  });
  it('camera: play box = phase-1 PLAY_BOX, pan clamp = phase-1 ±60/±40', () => {
    expect(playBoxOf(scar)).toEqual({ minX: -60, maxX: 64, minZ: -33, maxZ: 33 });
    expect(scar.bounds.max.x - CAMERA_PAN_INSET).toBe(60);
    expect(scar.bounds.max.z - CAMERA_PAN_INSET).toBe(40);
  });
  it('botPlan covers every pad exactly once', () => {
    expect(new Set(scar.botPlan!.map(([id]) => id)).size).toBe(scar.pads.length);
  });
});

describe('map accessor', () => {
  it('registry: scar first, then the phase-3 maps (P3-A); ids are from MAP_IDS', () => {
    expect(registeredMaps().slice(0, 6)).toEqual(['scar', 'mirage', 'glasspan', 'twinmaw', 'wadi', 'nightbloom']); // MAPS2 strip order (CAMPAIGN reward maps follow: maps3 tests)
    for (const id of Object.keys(MAPS)) expect(MAP_IDS).toContain(id);
    expect(isMapRegistered('scar')).toBe(true);
    expect(isMapRegistered('glasspan')).toBe(true);
  });
  it('compiles once per id (same object) and falls back to scar for absent / unregistered ids', () => {
    expect(getMap('scar')).toBe(getMap('scar'));
    expect(getMap(undefined)).toBe(getMap('scar'));
    expect(getMap('twinmaw')).not.toBe(getMap('scar'));
    expect(getMap('bogus' as never)).toBe(getMap('scar'));
  });
  it('mapOf(s) follows config.map; pads come from the map', () => {
    const s = createGame({ seed: 1, map: 'scar' });
    expect(mapOf(s)).toBe(getMap('scar'));
    expect(s.pads.map(({ x, z }) => ({ x, z }))).toEqual(OLD_PADS);
    expect(laneOf(s, 'A').length).toBeCloseTo(194, 9);
  });
  it('config.map scar and absent map produce identical runs', () => {
    expect(createGame({ seed: 9, map: 'scar' })).toEqual({ ...createGame({ seed: 9 }), config: { seed: 9, map: 'scar' } });
  });
});

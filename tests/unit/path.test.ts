import { describe, expect, it } from 'vitest';
import { pointSegmentDistance } from '../../src/sim/math';
import { buildPath, pointAt, normalAt } from '../../src/sim/path';
import { createGame } from '../../src/sim/state';
import type { LaneId, Vec2 } from '../../src/sim/types';
import { LANES, SCAR } from './helpers';

const LANE_POINTS = SCAR.lanes as Record<LaneId, Vec2[]>;
const PAD_POSITIONS = SCAR.pads;
const GROUND_LANES = SCAR.groundLanes;
const FORTRESS_MIN = SCAR.fortress.min;
const FORTRESS_MAX = SCAR.fortress.max;

describe('path', () => {
  it('lane lengths match the spec', () => {
    expect(LANES.A.length).toBeCloseTo(194, 6);
    expect(LANES.B.length).toBeCloseTo(188, 6);
    expect(LANES.N.length).toBeCloseTo(111.46, 1);
    expect(LANES.S.length).toBeCloseTo(111.46, 1);
  });
  it('A and B share the final waypoints from (8,0) to (46,0)', () => {
    const tail = (pts: { x: number; z: number }[]) => pts.slice(pts.findIndex((p) => p.x === 8 && p.z === 0));
    expect(tail(LANE_POINTS.A)).toEqual(tail(LANE_POINTS.B));
    expect(tail(LANE_POINTS.A)[0]).toEqual({ x: 8, z: 0 });
  });
  it('pointAt endpoints, midpoint and clamping', () => {
    const p = buildPath([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }]);
    expect(pointAt(p, 0)).toEqual({ x: 0, z: 0 });
    expect(pointAt(p, 20)).toEqual({ x: 10, z: 10 });
    expect(pointAt(p, 15)).toEqual({ x: 10, z: 5 });
    expect(pointAt(p, -5)).toEqual({ x: 0, z: 0 });
    expect(pointAt(p, 99)).toEqual({ x: 10, z: 10 });
    const n = normalAt(p, 5);
    expect(Math.hypot(n.x, n.z)).toBeCloseTo(1);
  });
  it('point-segment distance', () => {
    const a = { x: 0, z: 0 };
    const b = { x: 10, z: 0 };
    expect(pointSegmentDistance({ x: 5, z: 3 }, a, b)).toBeCloseTo(3);
    expect(pointSegmentDistance({ x: -3, z: 4 }, a, b)).toBeCloseTo(5);
    expect(pointSegmentDistance({ x: 13, z: 4 }, a, b)).toBeCloseTo(5);
  });
  it('pads: 22, 5.5–9 u from a ground lane, ≥6 u apart, outside the fortress', () => {
    expect(PAD_POSITIONS).toHaveLength(22);
    for (const p of PAD_POSITIONS) {
      let best = Infinity;
      for (const id of GROUND_LANES) {
        const pts = LANE_POINTS[id];
        for (let i = 1; i < pts.length; i++) best = Math.min(best, pointSegmentDistance(p, pts[i - 1]!, pts[i]!));
      }
      expect(best).toBeGreaterThanOrEqual(5.5);
      expect(best).toBeLessThanOrEqual(9);
      const inFort = p.x >= FORTRESS_MIN.x && p.x <= FORTRESS_MAX.x && p.z >= FORTRESS_MIN.z && p.z <= FORTRESS_MAX.z;
      expect(inFort).toBe(false);
    }
    for (let i = 0; i < PAD_POSITIONS.length; i++)
      for (let j = i + 1; j < PAD_POSITIONS.length; j++)
        expect(Math.hypot(PAD_POSITIONS[i]!.x - PAD_POSITIONS[j]!.x, PAD_POSITIONS[i]!.z - PAD_POSITIONS[j]!.z)).toBeGreaterThanOrEqual(6);
  });
});

describe('pads in a new game', () => {
  it('have unique ids 0..21 and start empty', () => {
    const pads = createGame({ seed: 1 }).pads;
    expect(pads.map((p) => p.id)).toEqual(Array.from({ length: 22 }, (_, i) => i));
    expect(pads.every((p) => p.turretId === null)).toBe(true);
  });
});

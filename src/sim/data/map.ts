// "The Scar" — lanes and build pads (DESIGN §3).
import type { LaneId, Vec2 } from '../types';
import { buildPath, type Path } from '../path';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const LANE_POINTS: Record<LaneId, Vec2[]> = {
  A: [p(-60, -28), p(-36, -28), p(-36, -8), p(-14, -8), p(-14, -24), p(8, -24), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
  B: [p(-60, 26), p(-40, 26), p(-40, 10), p(-20, 10), p(-20, 24), p(-2, 24), p(-2, 0), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
  N: [p(-64, -18), p(46, 0)],
  S: [p(-64, 18), p(46, 0)],
};

export const LANES: Record<LaneId, Path> = {
  A: buildPath(LANE_POINTS.A),
  B: buildPath(LANE_POINTS.B),
  N: buildPath(LANE_POINTS.N),
  S: buildPath(LANE_POINTS.S),
};

export const LANE_IDS: LaneId[] = ['A', 'B', 'N', 'S'];
export const GROUND_LANES: LaneId[] = ['A', 'B'];
export const AIR_LANES: LaneId[] = ['N', 'S'];
export const LANE_WIDTH = 5;

export const PAD_POSITIONS: Vec2[] = [
  p(-46, -22), p(-42, -14), p(-25, -15), p(-25, -2), p(-8, -16), p(-3, -30),
  p(14, -14), p(2, -8), p(-46, 18), p(-30, 17), p(-30, 4), p(-11, 17),
  p(-10, 30), p(-9, 4), p(4, 10), p(15, 7), p(15, -7), p(29, 6),
  p(29, 21), p(16, 20), p(43, 8), p(41, -7),
];

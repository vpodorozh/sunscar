// "Glasspan" (roadmap 3.1, PHASE3 §P3-A): one very long switchback ground lane across a fused-glass flat. Its legs run
// north–south, so the two straight air lanes (N, S) cross every leg at right angles. 14 pads sit in the gaps between
// legs: a long-range turret on a gap pad covers two or three legs, a short-range one covers at most two; splash pays.
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const GLASSPAN: MapDef = {
  id: 'glasspan',
  name: 'GLASSPAN',
  lanes: {
    A: [
      p(-62, -30), p(-50, -30), p(-50, 30), p(-28, 30), p(-28, -30), p(-6, -30), p(-6, 30), p(16, 30), p(16, 0), p(46, 0),
    ],
    N: [p(-64, -16), p(30, -16), p(46, 0)],
    S: [p(-64, 16), p(30, 16), p(46, 0)],
  },
  groundLanes: ['A'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    p(-58, 6), // 0  spawn leg, west side
    p(-39, -16), p(-39, 14), // 1–2  gap 1
    p(-17, -20), p(-17, 0), p(-17, 20), // 3–5  gap 2
    p(5, -20), p(5, 0), p(5, 20), // 6–8  gap 3
    p(26, -10), p(26, 12), p(38, -10), p(38, 10), // 9–12  approach
    p(16, -24), // 13  open glass: long range / air only
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [
    [-62, -33], [-62, 33],
    [18, -33], [18, 33],
    [44, -20], [44, 20],
    [64, -12], [64, 12],
  ],
  look: 'glass',
  terrainSeed: 7411,
  waves: 'glasspan',
  storm: 'table',
  opening: [[4, 'pulse'], [7, 'pulse']],
  botPlan: [
    [4, 'pulse'], [7, 'pulse'], [12, 'flak'], [1, 'mortar'], [5, 'mortar'], [8, 'arc'],
    [2, 'pulse'], [6, 'lance'], [3, 'stasis'], [13, 'flak'], [9, 'pulse'], [10, 'mortar'],
    [11, 'lance'], [0, 'pulse'],
  ],
};

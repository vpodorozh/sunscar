// "Drowned Wadi" (MAPS2 §3): a dry riverbed through the middle of the map. The short lane (A) walks the bed, the long
// lane (B) the south bank; both start together and split at a fork. On flood waves a flash flood runs up the bed,
// sweeps what it meets back to the bank, puts the six low pads under water and forces the column onto the bank road
// until the bed is dry (sim/mechanics/flood.ts).
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const WADI: MapDef = {
  id: 'wadi',
  name: 'DROWNED WADI',
  lanes: {
    A: [p(-62, 22), p(-46, 22), p(-46, 0), p(-28, 5), p(-6, -5), p(14, 3), p(30, 0), p(46, 0)],
    B: [p(-62, 22), p(-46, 22), p(-30, 22), p(-30, 36), p(-8, 36), p(-8, 20), p(10, 20), p(10, 36), p(30, 36), p(30, 0), p(46, 0)],
    N: [p(-64, -26), p(46, 0)],
    S: [p(-64, 8), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    /* low, in the bed   0–5  */ p(-34, -4), p(-18, 8), p(-14, -8), p(6, 8), p(6, -8), p(22, 8),
    /* north bluff       6–9  */ p(-38, -11), p(-21, -12), p(-2, -17), p(14, -11),
    /* south bank      10–17  */ p(-54, 14), p(-38, 15), p(-38, 30), p(-19, 28), p(-54, 30), p(1, 28), p(-1, 13), p(20, 28),
    /* gate            18–19  */ p(38, 10), p(38, -9),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -30], [-62, 40], [32, -30], [32, 40], [64, -12], [64, 12]],
  look: 'wadi',
  terrainSeed: 30771,
  waves: 'wadi',
  storm: 'table',
  opening: [[5, 'pulse'], [18, 'pulse']],
  botPlan: [
    [5, 'pulse'], [18, 'pulse'], [3, 'mortar'], [11, 'pulse'], [1, 'arc'], [7, 'lance'], [13, 'mortar'], [19, 'flak'],
    [0, 'pulse'], [15, 'pulse'], [8, 'mortar'], [16, 'stasis'], [10, 'pulse'], [4, 'arc'], [17, 'flak'], [9, 'lance'],
    [12, 'mortar'], [2, 'pulse'], [6, 'flak'], [14, 'pulse'],
  ],
  mechanic: {
    kind: 'flood', lane: 'A', to: 'B', fork: 16, bedTo: 112, lowPads: [0, 1, 2, 3, 4, 5],
    waves: [3, 6, 8, 10, 12, 14, 16, 18, 19, 20], endlessEvery: 2,
    delay: 9, bossDelay: 14, warn: 6, surge: 4, hold: 16, drain: 4,
    sweepFrac: 0.35, sweepStun: 1.2, sweepSpread: 8, wade: 0.5,
  },
};

/** Bed region (render and tests): within BED_HALF of lane A between lane distances BED_FROM and the flood's bedTo. */
export const WADI_BED = { from: 26, half: 10.5 };

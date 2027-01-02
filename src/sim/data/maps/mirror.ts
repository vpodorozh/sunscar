// "Mirror Flats" (docs/tech/CAMPAIGN.md §3.1): high noon on a white salt pan. Two ground lanes zig-zag across the flat
// and merge before the gate; a field of mirrors around a teal brine pool feeds one tower whose burning beam the player
// swings between four lane zones (mapAction 0–3, 15 = next; key G). Pads beside the lit zone are dazzled
// (sim/mechanics/beam.ts).
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const MIRROR: MapDef = {
  id: 'mirror',
  name: 'MIRROR FLATS',
  lanes: {
    A: [p(-62, -26), p(-40, -26), p(-40, -8), p(-14, -8), p(-14, -30), p(10, -30), p(10, -12), p(28, -12), p(28, 0), p(46, 0)],
    B: [p(-62, 26), p(-46, 26), p(-46, 10), p(-24, 10), p(-24, 30), p(0, 30), p(0, 12), p(28, 12), p(28, 0), p(46, 0)],
    N: [p(-64, -14), p(46, 0)],
    S: [p(-64, 14), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    /* north 0–9   */ p(-51, -17), p(-31, -17), p(-48, -2), p(-27, 0), p(-23, -19), p(-5, -19), p(-2, -38), p(19, -21), p(1, -9), p(19, -3),
    /* south 10–18 */ p(-55, 17), p(-35, 19), p(-35, 1), p(-14, 19), p(-12, 38), p(9, 21), p(-18, 1), p(20, 5), p(19, 21),
    /* gate 19–20  */ p(37, -9), p(37, 9),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -40], [-62, 40], [30, -40], [30, 40], [64, -12], [64, 12]],
  look: 'salt',
  terrainSeed: 61403,
  waves: 'mirror',
  storm: 'table',
  opening: [[19, 'pulse'], [20, 'pulse']],
  botPlan: [
    [19, 'pulse'], [20, 'pulse'], [9, 'mortar'], [17, 'pulse'], [8, 'pulse'], [16, 'arc'], [3, 'mortar'], [7, 'flak'],
    [15, 'pulse'], [18, 'flak'], [5, 'lance'], [13, 'mortar'], [12, 'stasis'], [1, 'pulse'], [11, 'pulse'], [2, 'arc'],
    [6, 'lance'], [4, 'mortar'], [14, 'flak'], [10, 'pulse'], [0, 'stasis'],
  ],
  mechanic: {
    kind: 'beam',
    zones: [{ lane: 'A', from: 44, to: 60 }, { lane: 'B', from: 35, to: 51 }, { lane: 'A', from: 113, to: 129 }, { lane: 'B', from: 99, to: 115 }],
    zonePads: [[1, 3, 12, 16], [3, 11, 12], [7, 8], [15]],
    travel: 2.5, burn: 12, burnFrac: 0.03, bossFrac: 0.25, shieldMult: 2, glare: 0.75,
  },
};

/** Render-only: the mirror tower and the brine pool (ellipse centre, radii). */
export const MIRROR_TOWER = { x: -6, z: 1 };
export const MIRROR_POOL = { x: 8, z: 0, rx: 7, rz: 4 };

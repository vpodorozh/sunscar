// "Nightbloom" (MAPS2 §4): a gorge at blue hour. The column enters from the west and reaches a fork guarded by two
// stone sluice doors; the player picks the branch (mapAction 0, key G). North is the long winding branch, south the
// short one. A branch left empty blooms and its turrets hit harder (sim/mechanics/gates.ts).
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const NIGHTBLOOM: MapDef = {
  id: 'nightbloom',
  name: 'NIGHTBLOOM',
  lanes: {
    A: [p(-62, 0), p(-40, 0), p(-40, -24), p(-16, -24), p(-16, -8), p(6, -8), p(6, -26), p(26, -26), p(26, 0), p(46, 0)],
    B: [p(-62, 0), p(-40, 0), p(-40, 22), p(-8, 22), p(-8, 10), p(26, 10), p(26, 0), p(46, 0)],
    N: [p(-64, -36), p(46, 0)],
    S: [p(-64, 34), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    /* approach  0–3  */ p(-51, -8), p(-51, 8), p(-32, -8), p(-32, 7),
    /* north     4–11 */ p(-48, -16), p(-28, -16), p(-28, -32), p(-5, -16), p(14, -17), p(16, -34), p(34, -18), p(15, -8),
    /* centre    12   */ p(-4, 1),
    /* south    13–19 */ p(-48, 16), p(-28, 14), p(-24, 30), p(-16, 14), p(0, 18), p(12, 18), p(18, 2),
    /* gate     20–21 */ p(36, -8), p(36, 8),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -38], [-62, 34], [30, -38], [30, 34], [64, -12], [64, 12]],
  look: 'bloom',
  terrainSeed: 88172,
  waves: 'nightbloom',
  storm: 'table',
  opening: [[20, 'pulse'], [21, 'pulse']],
  botPlan: [
    [20, 'pulse'], [21, 'pulse'], [12, 'mortar'], [7, 'pulse'], [17, 'pulse'], [8, 'arc'], [19, 'mortar'], [5, 'mortar'],
    [14, 'flak'], [10, 'flak'], [16, 'stasis'], [11, 'lance'], [2, 'pulse'], [3, 'pulse'], [18, 'arc'], [4, 'pulse'],
    [13, 'mortar'], [9, 'lance'], [15, 'flak'], [6, 'stasis'], [0, 'pulse'], [1, 'mortar'],
  ],
  mechanic: {
    kind: 'gates', fork: 22, rejoin: 132, branches: ['A', 'B'],
    padBranch: [-1, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0, 0, -1, 1, 1, 1, 1, 1, 1, 1, -1, -1],
    cooldown: 6, chargeTime: 18, drainTime: 14, maxBonus: 0.75,
  },
};

/** Sluice door positions (render / touch pick), either side of the fork on the approach lane. */
export const NIGHTBLOOM_DOORS = { x: -40, north: -5, south: 5, pick: 5 };

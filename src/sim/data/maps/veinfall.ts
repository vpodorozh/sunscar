// "Veinfall" (docs/tech/CAMPAIGN.md §3.3): a red canyon at golden hour. Two ground lanes cross once at (-26, -6) and
// merge at (28, 0) before the gate. Six pads sit on glowing Solite seams (vein pads): kills credited to the turret on
// a vein pad pay double until that vein is spent (sim/mechanics/veins.ts). The vein pads see only the first third of
// one lane; the four pads around the crossing (2, 3, 6, 8) cover both lanes and are the tactical prize. OWNER: package D.
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const VEINFALL: MapDef = {
  id: 'veinfall',
  name: 'VEINFALL',
  lanes: {
    A: [p(-62, -26), p(-26, -26), p(-26, 14), p(2, 14), p(2, 30), p(28, 30), p(28, 0), p(46, 0)],
    B: [p(-62, 26), p(-44, 26), p(-44, -6), p(6, -6), p(6, -28), p(28, -28), p(28, 0), p(46, 0)],
    N: [p(-64, -10), p(46, 0)],
    S: [p(-64, 10), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    /* 0–9   */ p(-52, -17), p(-40, -35), p(-35, -16), p(-17, -17), p(-53, 10), p(-53, -8), p(-35, 4), p(-35, 17), p(-17, 4), p(-17, 23),
    /* 10–17 */ p(-8, -15), p(-5, 4), p(-7, 23), p(11, 21), p(15, -17), p(15, -37), p(19, -5), p(19, 12),
    /* gate 18–20 */ p(37, -10), p(37, 10), p(37, -24),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -40], [-62, 36], [30, -40], [30, 36], [64, -12], [64, 12]],
  look: 'canyon',
  terrainSeed: 90217,
  waves: 'veinfall',
  storm: 'table',
  opening: [[18, 'pulse'], [19, 'pulse']],
  // Lance and Pulse on the veins first (the greed), then the crossing pads, then the merge and the gate
  botPlan: [
    [18, 'pulse'], [19, 'pulse'], [5, 'pulse'], [0, 'lance'], [3, 'mortar'], [6, 'arc'], [4, 'pulse'], [1, 'lance'],
    [8, 'mortar'], [9, 'lance'], [16, 'lance'], [2, 'pulse'], [11, 'flak'], [17, 'flak'], [15, 'lance'], [10, 'stasis'],
    [13, 'mortar'], [12, 'pulse'], [14, 'arc'], [7, 'flak'], [20, 'lance'],
  ],
  mechanic: { kind: 'veins', pads: [0, 1, 4, 5, 9, 15], reserve: 500, bonus: 1.0 },
};

/** Render-only water: the spring pool beside the merge and the stream from it to the south edge (a ford on lane A). */
export const VEINFALL_SPRING = { x: 13, z: 3, rx: 4, rz: 5 };

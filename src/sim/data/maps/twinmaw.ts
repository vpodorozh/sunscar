// "Twin Maw" (roadmap 3.1, PHASE3 §P3-A): two ground lanes that never merge and strike the fortress from opposite
// flanks through two gates (A → west gate, gates[0]; B → east gate, gates[1]). The layout is point-symmetric about
// the fortress: pads 12–23 mirror pads 0–11 (same order), so the budget has to be split. Storms alternate sides.
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });
/** Point mirror through the map centre (the fortress core). */
const m = (v: Vec2): Vec2 => ({ x: v.x === 0 ? 0 : -v.x, z: v.z === 0 ? 0 : -v.z });

const LANE_A = [p(-62, -32), p(-26, -32), p(-26, -16), p(-50, -16), p(-50, 18), p(-32, 18), p(-32, 0), p(-8.5, 0)];
const WEST_PADS = [
  p(-38, -24), p(-54, -24), p(-14, -24), p(-38, -4), p(-41, 8), p(-20, 10),
  p(-20, -8), p(-58, 4), p(-41, 28), p(-22, 26), p(-12, -15), p(-10, 20),
];

export const TWINMAW: MapDef = {
  id: 'twinmaw',
  name: 'TWIN MAW',
  lanes: {
    A: LANE_A,
    B: LANE_A.map(m),
    N: [p(-40, -44), p(-8.5, 0)],
    S: [p(40, 44), p(8.5, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [...WEST_PADS, ...WEST_PADS.map(m)],
  gates: [p(-8.5, 0), p(8.5, 0)],
  core: p(0, 0),
  fortress: { min: p(-8.5, -10), max: p(8.5, 10), yaw: 0 },
  cannonMuzzle: { x: -4.5, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  // both spawn corners and the far pads: the map is point-symmetric, so the hull is the full rectangle
  cameraHull: [
    [-62, -34], [-62, 34],
    [62, -34], [62, 34],
  ],
  look: 'maw',
  terrainSeed: 90210,
  waves: 'twinmaw',
  storm: 'alternate',
  opening: [[6, 'pulse'], [18, 'pulse']],
  botPlan: [
    [6, 'pulse'], [18, 'pulse'], [3, 'pulse'], [15, 'pulse'], [5, 'mortar'], [17, 'mortar'],
    [0, 'arc'], [12, 'arc'], [11, 'flak'], [23, 'flak'], [4, 'stasis'], [16, 'stasis'],
    [10, 'lance'], [22, 'lance'], [2, 'pulse'], [14, 'pulse'], [9, 'mortar'], [21, 'mortar'],
    [1, 'flak'], [13, 'flak'], [7, 'pulse'], [19, 'pulse'], [8, 'arc'], [20, 'arc'],
  ],
};

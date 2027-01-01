// "The Scar" — lanes, pads, fortress and plans (DESIGN §3). Numbers moved verbatim from phase-1 data/map.ts,
// constants.ts (GATE, CORE, FORTRESS_MIN/MAX, CANNON_MUZZLE, PLAY_MIN/MAX), render/camera.ts (PLAY_HULL),
// bot.ts (BOT_BUILD_ORDER) and data/opening.ts (OPENING.turrets). The golden fixture depends on every value here.
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const SCAR: MapDef = {
  id: 'scar',
  name: 'THE SCAR',
  lanes: {
    A: [p(-60, -28), p(-36, -28), p(-36, -8), p(-14, -8), p(-14, -24), p(8, -24), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
    B: [p(-60, 26), p(-40, 26), p(-40, 10), p(-20, 10), p(-20, 24), p(-2, 24), p(-2, 0), p(8, 0), p(22, 0), p(22, 14), p(36, 14), p(36, 0), p(46, 0)],
    N: [p(-64, -18), p(46, 0)],
    S: [p(-64, 18), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    p(-46, -22), p(-42, -14), p(-25, -15), p(-25, -2), p(-8, -16), p(-3, -30),
    p(14, -14), p(2, -8), p(-46, 18), p(-30, 17), p(-30, 4), p(-11, 17),
    p(-10, 30), p(-9, 4), p(4, 10), p(15, 7), p(15, -7), p(29, 6),
    p(29, 21), p(16, 20), p(43, 8), p(41, -7),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  // far-end corners of the play box (all lane entrances), the wide pad field, then tapering to the fortress (the
  // empty desert corners beside the fortress may crop, which matters in portrait) — MOBILE §A3
  cameraHull: [
    [-60, -33], [-60, 33],
    [-12, -33], [-12, 33],
    [32, -24], [32, 24],
    [64, -12], [64, 12],
  ],
  look: 'scar',
  terrainSeed: 1337,
  waves: 'scar',
  storm: 'table',
  opening: [[17, 'pulse'], [15, 'pulse']],
  botPlan: [
    [17, 'pulse'], [15, 'pulse'], [14, 'mortar'], [16, 'pulse'], [7, 'arc'], [13, 'stasis'],
    [20, 'flak'], [3, 'mortar'], [10, 'pulse'], [19, 'flak'], [21, 'lance'], [6, 'arc'],
    [2, 'pulse'], [11, 'mortar'], [18, 'lance'], [4, 'flak'], [9, 'stasis'], [1, 'pulse'],
    [8, 'pulse'], [0, 'mortar'], [12, 'flak'], [5, 'arc'],
  ],
};

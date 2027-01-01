// "Mirage Hollow" (MAPS2 §2): a spring-fed pool in a green hollow, a stream running north–south through it. The two
// ground lanes skirt the pool, each wading the stream once (the fords), and merge east of the water. Seven grove pads
// around the water grow the turret standing on them one stage per cleared wave (sim/mechanics/grove.ts).
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const MIRAGE: MapDef = {
  id: 'mirage',
  name: 'MIRAGE HOLLOW',
  lanes: {
    A: [p(-62, -30), p(-38, -30), p(-38, -16), p(8, -16), p(8, -32), p(28, -32), p(28, 0), p(46, 0)],
    B: [p(-62, 28), p(-48, 28), p(-48, 15), p(-24, 15), p(-24, 31), p(0, 31), p(0, 15), p(28, 15), p(28, 0), p(46, 0)],
    N: [p(-64, -12), p(46, 0)],
    S: [p(-64, 12), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    p(-50, -22), p(-30, -23), p(-27, -8), p(0, -9), p(-20, -23), p(0, -24), p(17, -23), p(19, -12), p(36, -10), p(36, 9),
    p(20, 4), p(14, 23), p(8, 7), p(-17, 23), p(-6, 23), p(-36, 7), p(-27, 8), p(-56, 20), p(-36, 23), p(38, -22),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -35], [-62, 35], [30, -35], [30, 35], [64, -12], [64, 12]],
  look: 'oasis',
  terrainSeed: 52013,
  waves: 'mirage',
  storm: 'table',
  opening: [[10, 'pulse'], [9, 'pulse']],
  botPlan: [
    [10, 'pulse'], [9, 'pulse'], [3, 'mortar'], [13, 'pulse'], [2, 'arc'], [14, 'mortar'], [12, 'pulse'], [8, 'flak'],
    [4, 'lance'], [16, 'stasis'], [6, 'pulse'], [18, 'mortar'], [11, 'flak'], [7, 'arc'], [5, 'pulse'], [15, 'lance'],
    [1, 'mortar'], [0, 'pulse'], [17, 'flak'], [19, 'stasis'],
  ],
  mechanic: {
    kind: 'grove', pads: [2, 3, 4, 12, 13, 14, 16], maxStage: 5, dmgPerStage: 0.08, rangePerStage: 0.02,
    fords: [{ lane: 'A', from: 59, to: 69 }, { lane: 'B', from: 74, to: 84 }], fordSlow: 0.4,
  },
};

/** Render / test geometry of the water (render reads it through the look; the sim never does). */
export const MIRAGE_WATER = {
  pool: { x: -12, z: 0, rx: 13, rz: 8 },
  stream: { x: -12, half: 2.5, spans: [[-44, -8], [8, 44]] as [number, number][] },
};

// "Emerald Terraces" (docs/tech/CAMPAIGN.md §3.2): late-afternoon hot-spring terraces, moss and palms over ochre rock.
// Two ground lanes wind through the terraces and merge 16 before the gate. Five hot springs sit in the lanes: kills
// around a spring build its pressure and a full spring erupts, throwing the column back (sim/mechanics/vents.ts).
import type { MapDef, Vec2 } from '../../types';

const p = (x: number, z: number): Vec2 => ({ x, z });

export const TERRACES: MapDef = {
  id: 'terraces',
  name: 'EMERALD TERRACES',
  lanes: {
    A: [p(-62, -18), p(-44, -18), p(-44, -34), p(-20, -34), p(-20, -14), p(4, -14), p(4, -30), p(30, -30), p(30, 0), p(46, 0)],
    B: [p(-62, 18), p(-40, 18), p(-40, 34), p(-14, 34), p(-14, 12), p(10, 12), p(10, 28), p(30, 28), p(30, 0), p(46, 0)],
    N: [p(-64, -6), p(46, 0)],
    S: [p(-64, 6), p(46, 0)],
  },
  groundLanes: ['A', 'B'],
  airLanes: ['N', 'S'],
  laneWidth: 5,
  pads: [
    /* north 0–9   */ p(-53, -27), p(-53, -9), p(-35, -25), p(-29, -17), p(-12, -24), p(-4, -26), p(-8, -5), p(13, -21), p(13, -39), p(21, -18),
    /* south 10–17 */ p(-51, 27), p(-51, 9), p(-27, 25), p(-6, 23), p(2, 21), p(-2, 3), p(19, 19), p(21, 6),
    /* gate 18–20  */ p(38, -9), p(38, 9), p(39, -24),
  ],
  gates: [p(46, 0)],
  core: p(52, 0),
  fortress: { min: p(46, -10), max: p(62, 10), yaw: 0 },
  cannonMuzzle: { x: 50, y: 14, z: 0 },
  bounds: { min: p(-64, -44), max: p(64, 44) },
  cameraHull: [[-62, -40], [-62, 38], [32, -40], [32, 38], [64, -12], [64, 12]],
  look: 'springs',
  terrainSeed: 27719,
  waves: 'terraces',
  storm: 'table',
  opening: [[18, 'pulse'], [19, 'pulse']],
  botPlan: [
    [18, 'pulse'], [19, 'pulse'], [17, 'mortar'], [14, 'pulse'], [7, 'pulse'], [15, 'flak'], [4, 'arc'], [9, 'mortar'],
    [16, 'flak'], [13, 'mortar'], [5, 'lance'], [6, 'stasis'], [20, 'pulse'], [12, 'arc'], [3, 'pulse'], [2, 'mortar'],
    [11, 'lance'], [8, 'pulse'], [1, 'flak'], [10, 'pulse'], [0, 'stasis'],
  ],
  mechanic: {
    kind: 'vents',
    vents: [p(-20, -24), p(4, -22), p(-14, 23), p(10, 20), p(30, 0)],
    feed: 14, need: 10, radius: 11, frac: 0.6, stun: 2, back: 6, bossFrac: 0.05, bossStun: 0.6, cd: 4, decay: 8,
  },
};

/** Render-only: the two terrace pools (centre, radii). */
export const TERRACES_POOLS: [x: number, z: number, rx: number, rz: number][] = [[-30, -2, 8, 5], [12, -4, 5, 4]];

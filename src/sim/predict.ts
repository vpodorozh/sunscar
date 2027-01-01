// Lead prediction shared by turret kinds (mortar), the bot and the cannon aim (split out of turrets.ts in P3-0 so
// kind files never import sim/turrets.ts).
import { enemySpeed } from './enemies';
import { laneOf } from './map';
import { normalAt, pointAt } from './path';
import type { Enemy, GameState, Vec2 } from './types';

const aimTmp: Vec2 = { x: 0, z: 0 };
const nTmp: Vec2 = { x: 0, z: 0 };

/** Predicted position of e after `time` seconds on its lane, incl. lateral offset. */
export function predictPosition(s: GameState, e: Enemy, time: number, out: Vec2 = { x: 0, z: 0 }): Vec2 {
  const lane = laneOf(s, e.lane);
  const d = Math.min(lane.length, e.dist + enemySpeed(e) * time);
  pointAt(lane, d, aimTmp);
  normalAt(lane, d, nTmp);
  out.x = aimTmp.x + nTmp.x * e.offset;
  out.z = aimTmp.z + nTmp.z * e.offset;
  return out;
}

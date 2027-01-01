// Wave-table DSL shared by every map's table (P3-0). `g(type, count, interval, lanes, delay?, hpScale?)`.
import type { EnemyType, LaneId, WaveDef, WaveGroup } from '../../types';

export type LaneSpec = 'A' | 'B' | 'AB' | 'N' | 'S' | 'NS';

export function g(type: EnemyType, count: number, interval: number, lanes: LaneSpec, delay = 0, hpScale?: number): WaveGroup {
  const group: WaveGroup = { type, count, interval, delay, lanes: lanes.split('') as LaneId[] };
  if (hpScale !== undefined) group.hpScale = hpScale;
  return group;
}

export const w = (groups: WaveGroup[], storm = false): WaveDef => ({ groups, storm });

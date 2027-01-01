// Sand Colossus hooks (PHASE3 §P3-E). onSpawn sets up the per-enemy state the boss behaviour (sim/bosses/colossus.ts)
// and the renderer read. e.data keys (plain numbers, serialised):
//   p0 p1 p2  plate HP left (0 = broken)      pm  plate max HP
//   pod       seconds to the next volley        fl  seconds until the pods in flight land (0 = none in flight)
//   d0 d1 …   landing lane distance per pod     l0 l1 …  landing lane (index into the map's groundLanes)
import { COLOSSUS_CYCLE as C } from '../../data/enemies/colossus';
import type { EnemyHooks } from '../types';

export const COLOSSUS_HOOKS: EnemyHooks = {
  onSpawn(_s, e) {
    const pm = e.maxHp * C.plateFrac;
    const d: Record<string, number> = { pm, pod: C.podFirst, fl: 0 };
    for (let i = 0; i < C.plates; i++) d[`p${i}`] = pm;
    e.data = d;
  },
};

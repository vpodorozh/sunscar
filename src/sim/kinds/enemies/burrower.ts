// Burrower hooks (PHASE3 §P3-C). The def's spawnBurrowed makes it untargetable + immune and moves it at burrowSpeed;
// onStep (step 5, after movement) surfaces it once it has tunnelled BURROWER_SURFACE of its lane and emits
// { t: 'surface' } (debris burst in fx/kinds/burrower.ts).
import { BURROWER_SURFACE } from '../../data/enemies/burrower';
import { emit } from '../../events';
import { laneOf } from '../../map';
import type { EnemyHooks } from '../types';

export const BURROWER_HOOKS: EnemyHooks = {
  onStep(s, e) {
    if (!e.burrowed) return;
    if (e.dist < laneOf(s, e.lane).length * BURROWER_SURFACE) return;
    e.burrowed = false;
    emit(s, { t: 'surface', id: e.id, type: e.type, x: e.x, z: e.z });
  },
};

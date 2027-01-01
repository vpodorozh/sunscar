// Splitter hooks (PHASE3 §P3-C). onDeath (step 9, before removal): release SPLITTER_CHILDREN scuttlers where it fell,
// staggered a little along the lane so they fan out instead of stacking. spawnEnemy counts each child in
// waveRemaining[e.wave], so the wave stays open until they die or leak. Emits { t: 'split' } for fx / sfx.
import { SPLITTER_CHILDREN } from '../../data/enemies/splitter';
import { spawnEnemy } from '../../enemies';
import { emit } from '../../events';
import { laneOf } from '../../map';
import type { EnemyHooks } from '../types';

/** Arc-length spacing between children along the lane. */
const STAGGER = 0.7;

export const SPLITTER_HOOKS: EnemyHooks = {
  onDeath(s, e) {
    const len = laneOf(s, e.lane).length;
    for (let i = 0; i < SPLITTER_CHILDREN; i++) {
      const d = e.dist + (i - (SPLITTER_CHILDREN - 1) / 2) * STAGGER;
      spawnEnemy(s, 'scuttler', e.lane, e.wave, 1, Math.min(len - 0.01, Math.max(0, d)));
    }
    emit(s, { t: 'split', id: e.id, x: e.x, z: e.z, n: SPLITTER_CHILDREN });
  },
};

// Burrower fx (PHASE3 §P3-C). Surface: the ground erupts — a sand column, rock chunks, a crater scorch and double shock
// rings (a smaller cousin of the Leviathan surfacing). Death: a rocky blast that flings the drill.
import type { EnemyFx } from './types';

const ROCK = 0x6b4a3a;

export const BURROWER_FX: EnemyFx = {
  onEvent(api, ev) {
    if (ev.t !== 'surface') return;
    const { x, z } = ev;
    const PR = api.PR;
    const b = api.budget;
    if (b.smoke > 0) {
      api.smoke.burst(PR.sand!, 46, x, 0.8, z, 4, 15, 1.3, { up: 2.0, jitter: 1.6, lifeVar: 0.6 });
      api.smoke.burst(PR.dust!, 18, x, 0.4, z, 5, 11, 1.0, { up: 0.1, jitter: 1.5 });
      b.smoke -= 64;
    }
    if (b.debris > 0) { api.debris.spawn(x, 0.8, z, 18, 12, ROCK, 0.45, 0, 1.6, 2.2); b.debris -= 18; }
    if (b.spark > 0) { api.particles.burst(PR.ember!, 12, x, 0.8, z, 4, 12, 0.8, { up: 1.4 }); b.spark -= 12; }
    api.ground.ring(x, z, 1, 6, 0.5, 0xffd9a0, 1.4, 1.0);
    api.ground.ring(x, z, 0.5, 8, 0.8, 0xd9a066, 0.7, 1.4);
    api.ground.scorch(x, z, 2.6, 2.6, Math.random() * 6, 0, 16, 0, 0.45);
    api.addTrauma(0.22, x, z);
    api.stop(28);
  },

  onDeath(api, e, pos) {
    const { x, z } = pos;
    const dm = e.overkill ? 1.6 : 1;
    api.explosion(x, pos.y - 0.6, z, 2.6, 0.85, { scorch: true, debrisColor: ROCK });
    api.debris.spawn(x, pos.y, z, Math.round(18 * dm), 10, ROCK, 0.42, 0.5, 1.1, 2.4);
    api.debris.spawn(x, pos.y + 0.5, z, 1, 14, 0xc79a4a, 0.75, 0.4, 2.0, 2.6); // the drill, spinning away
    if (api.budget.smoke > 0) { api.smoke.burst(api.PR.sand!, 18, x, 0.6, z, 3, 9, 1.0, { up: 0.8, jitter: 1 }); api.budget.smoke -= 18; }
    api.addTrauma(0.12, x, z);
  },
};

// Splitter fx (PHASE3 §P3-C). Death: a wet chitin pop with shell fragments; the `split` event that follows in the same
// frame tears the brood sac open — a red shock ring, four hot jets fanning out where the scuttlers scatter, a flash
// and a tiny hit-stop so the burst reads even in a crowd.
import type { EnemyFx } from './types';

const SHELL = 0x5c3844;
const SEAM = 0xff2e4d;

export const SPLITTER_FX: EnemyFx = {
  onDeath(api, e, pos) {
    api.deathSmall(e, pos);
    const b = api.budget;
    if (b.debris > 0) { api.debris.spawn(pos.x, pos.y + 0.4, pos.z, 12, 8, SHELL, 0.34, 0.5, 1.1, 1.8); b.debris -= 12; }
    api.particles.emit(api.PR.redPop!, pos.x, pos.y + 0.3, pos.z, 0, 0, 0, 0.12, 2.2);
  },

  onEvent(api, ev) {
    if (ev.t !== 'split') return;
    const { x, z } = ev;
    const y = 1.0;
    const p = api.particles;
    const PR = api.PR;
    api.ground.ring(x, z, 0.4, 4.2, 0.35, SEAM, 1.8, 0.45);
    p.emit(PR.flash!, x, y, z, 0, 0, 0, 0.07, 2.2);
    // four jets, one per child, fanning out from a random start angle
    const a0 = Math.random() * Math.PI * 2;
    for (let i = 0; i < ev.n; i++) {
      const a = a0 + (i / ev.n) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      if (api.budget.spark <= 0) break;
      for (let k = 0; k < 7; k++) {
        const sp = 7 + Math.random() * 9;
        p.emit(k % 2 ? PR.hotSpark! : PR.spark!, x, y, z, dx * sp + (Math.random() - 0.5) * 3, 4 + Math.random() * 6, dz * sp + (Math.random() - 0.5) * 3, 0.35 + Math.random() * 0.2, 1.1);
      }
      p.emit(PR.redPop!, x + dx * 1.2, y * 0.6, z + dz * 1.2, dx * 2, 1, dz * 2, 0.15, 1.2);
      api.budget.spark -= 8;
    }
    if (api.budget.smoke > 0) { api.smoke.burst(PR.dust!, 8, x, 0.4, z, 3, 7, 0.7, { up: 0.2, jitter: 1 }); api.budget.smoke -= 8; }
    if (api.budget.lights > 0) { api.lights.flash(x, 2.2, z, 0xff5a4a, 420, 0.18, 14); api.budget.lights--; }
    api.addTrauma(0.07, x, z);
    api.stop(16);
  },
};

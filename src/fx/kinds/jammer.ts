// Jammer fx (PHASE3 §P3-C). Death: the jamming field collapses — a violet ring implodes from the aura radius onto the
// body, a spray of static sparks and a brief chromatic glitch, then a compact electrical blast throws the dish.
import { JAMMER_AURA } from '../../sim/data/enemies/jammer';
import type { EnemyFx } from './types';

const VIOLET = 0xc07bff;

export const JAMMER_FX: EnemyFx = {
  onDeath(api, _e, pos) {
    const { x, z } = pos;
    const PR = api.PR;
    api.ground.ring(x, z, JAMMER_AURA.radius, 0.3, 0.22, VIOLET, 1.8, 0.5);
    if (api.budget.spark > 0) { api.particles.burst(PR.cyanSpark!, 22, x, pos.y + 1.6, z, 6, 16, 0.4, { up: 0.9 }); api.budget.spark -= 22; }
    api.chroma(0.005);
    if (api.budget.lights > 0) { api.lights.flash(x, 3, z, VIOLET, 520, 0.25, 16); api.budget.lights--; }
    api.after(0.2, () => {
      api.explosion(x, pos.y - 0.3, z, 2.2, 0.7, { scorch: true, color: VIOLET, debrisColor: 0x3b3f46 });
      api.ground.ring(x, z, 0.5, 6.5, 0.4, VIOLET, 1.4, 0.35);
      api.debris.spawn(x, pos.y + 1.8, z, 1, 10, 0x5b6068, 0.7, 0.1, 1.8, 2.4); // the dish, flung
      api.debris.spawn(x, pos.y + 1, z, 8, 8, 0x3b3f46, 0.25, 0.6, 1, 1.6);
      api.particles.burst(PR.blueGlow!, 12, x, pos.y + 1.2, z, 2, 8, 0.6, { up: 0.6 });
      api.addTrauma(0.08, x, z);
    });
  },
};

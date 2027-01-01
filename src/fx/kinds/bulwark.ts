// Bulwark fx (PHASE3 §P3-C). wallHit: cyan shards spit off the wall where it soaked the shot; when the wall breaks
// (wallHp 0) it shatters like glass — a fan of shards, a cyan shock ring, a flash and a short hit-stop. Death: the
// crawler shudders, glowing, then its armour plates blow off in big tumbling slabs over a heavy blast and burning wreck.
import * as THREE from 'three';
import type { DeathEvent, EnemyFx, FxApi } from './types';

const CYAN = 0x6ae0ff;
const ARMOR = 0x8a7060;
const v = new THREE.Vector3();

/** World point on the wall's face in front of bulwark `id` (yaw from the renderer). */
function wallPoint(api: FxApi, id: number, x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const yaw = api.enemies.yawOf(id);
  return out.set(x + Math.sin(yaw) * 2.4, 1.6, z + Math.cos(yaw) * 2.4);
}

function shatter(api: FxApi, id: number, x: number, z: number): void {
  const w = wallPoint(api, id, x, z, v);
  const PR = api.PR;
  const yaw = api.enemies.yawOf(id);
  for (let i = 0; i < 46; i++) { // shards fan forward and out
    const a = yaw + (Math.random() - 0.5) * 2.2;
    const sp = 6 + Math.random() * 16;
    api.particles.emit(i % 3 ? PR.shard! : PR.cyanSpark!, w.x + (Math.random() - 0.5) * 3, 0.4 + Math.random() * 2.6, w.z + (Math.random() - 0.5) * 3,
      Math.sin(a) * sp, 2 + Math.random() * 8, Math.cos(a) * sp, 0.5 + Math.random() * 0.4, 1.2);
  }
  api.particles.emit(PR.flash!, w.x, w.y, w.z, 0, 0, 0, 0.08, 3.2);
  api.ground.ring(w.x, w.z, 1, 7.5, 0.45, CYAN, 1.8, 0.5);
  api.lights.flash(w.x, 2.5, w.z, CYAN, 900, 0.3, 20);
  api.postFlash(0.05, CYAN);
  api.chroma(0.006);
  api.addTrauma(0.18, x, z);
  api.stop(45);
}

function armourShatter(api: FxApi, e: DeathEvent, pos: THREE.Vector3): void {
  const { x, z } = pos;
  const dm = e.overkill ? 1.5 : 1;
  const PR = api.PR;
  api.explosion(x, pos.y - 0.4, z, 4, 1.4, { scorch: true, debrisColor: 0x2b1d24 });
  api.debris.spawn(x, pos.y + 1.2, z, Math.round(7 * dm), 11, ARMOR, 1.0, 0.35, 1.5, 3.2); // armour slabs
  api.debris.spawn(x, pos.y + 0.8, z, Math.round(26 * dm), 13, 0x3a262e, 0.4, 0.9, 1.1, 2.4);
  api.particles.burst(PR.shard!, 26, x, pos.y + 1.5, z, 6, 18, 0.6, { up: 0.8 }); // the projector lenses
  api.particles.burst(PR.fire!, 24, x, pos.y + 0.5, z, 2, 9, 0.7, { up: 0.7, jitter: 1.5 });
  api.smoke.burst(PR.darkSmoke!, 16, x, pos.y + 1, z, 1, 5, 2.0, { up: 0.8, jitter: 2 });
  api.ground.ring(x, z, 0.8, 8, 0.5, 0xffa040, 1.3, 0.8);
  api.debris.wreck(x, z, 8);
  api.lights.flash(x, 3, z, 0xffa040, 1100, 0.35, 30);
  api.addTrauma(0.32, x, z);
  api.stop(55);
}

export const BULWARK_FX: EnemyFx = {
  onEvent(api, ev) {
    if (ev.t !== 'wallHit') return;
    if (ev.wallHp <= 0) { shatter(api, ev.id, ev.x, ev.z); return; }
    if (api.budget.spark <= 0) return;
    const w = wallPoint(api, ev.id, ev.x, ev.z, v);
    const ox = (Math.random() - 0.5) * 3;
    const oy = (Math.random() - 0.5) * 1.6;
    api.particles.burst(api.PR.cyanSpark!, 4, w.x + ox, w.y + oy, w.z, 3, 9, 0.25, { up: 0.3 });
    api.particles.emit(api.PR.blueGlow!, w.x + ox, w.y + oy, w.z, 0, 0, 0, 0.12, 1.4);
    api.budget.spark -= 5;
  },

  onDeath(api, e, pos) {
    api.enemies.addCorpse('bulwark', pos.x, pos.z, api.enemies.yawOf(e.id), 0.22);
    api.particles.burst(api.PR.hotSpark!, 16, pos.x, pos.y + 1, pos.z, 5, 14, 0.3);
    const p = pos.clone();
    api.after(0.22, () => armourShatter(api, e, p));
  },
};

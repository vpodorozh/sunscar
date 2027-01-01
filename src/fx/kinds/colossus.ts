// Sand Colossus fx (PHASE3 §P3-E).
//  plateBreak  the slab blows off its socket: boss hit-stop, tumbling armour slabs and brass shrapnel, molten spray from
//              the socket, a shock ring, a screen kick away from the plate and a flash; the third break ("core
//              exposed") doubles everything and flares the core.
//  podLaunch   a mortar thump and smoke from the back, a glowing pod arcing over the lane with a smoke trail, and a
//              dusty impact where the scuttlers land.
//  death       the most spectacular moment of a run: a long boss freeze and slow-motion, the keep shudders while
//              explosions chain across hull and legs, the knees blow and it collapses (render/models/enemies/colossus.ts
//              colossusCollapse), its belly slams into the sand (shockwave, dust wall), then the core goes up in a
//              white-hot pillar and the wreck burns.
import * as THREE from 'three';
import { COLOSSUS_CYCLE } from '../../sim/data/enemies/colossus';
import {
  COLLAPSE, COLOSSUS_CORE, COLOSSUS_MORTARS, COLOSSUS_PLATES, COLOSSUS_SCALE, colossusCollapse,
} from '../../render/models/enemies/colossus';
import type { DeathEvent, EnemyFx, FxApi } from './types';

const PLATE = 0xa89270;
const BRASS = 0xc79a4a;
const HULL = 0x6e553d;
const MOLTEN = 0xff5a1f;
const v = new THREE.Vector3();

/** Model-space point of colossus `id` → world (yaw from the renderer, ground-level origin). */
function world(yaw: number, x: number, z: number, lx: number, ly: number, lz: number, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const k = COLOSSUS_SCALE;
  return out.set(x + (lx * c + lz * s) * k, ly * k, z + (-lx * s + lz * c) * k);
}

function plateBreak(api: FxApi, id: number, plate: number, x: number, z: number): void {
  const yaw = api.enemies.yawOf(id);
  const slot = COLOSSUS_PLATES[plate] ?? COLOSSUS_PLATES[0]!;
  const p = world(yaw, x, z, slot.x, slot.y, slot.z, v).clone();
  const last = plate === COLOSSUS_CYCLE.plates - 1;
  const k = last ? 1.8 : 1;
  const PR = api.PR;
  // outward normal of the plate in world space
  const ny = yaw + slot.ry;
  const nx = Math.sin(ny), nz = Math.cos(ny);
  api.stop(last ? 150 : 110, true);
  api.particles.emit(PR.flash!, p.x, p.y, p.z, 0, 0, 0, 0.1, 5 * k);
  api.particles.emit(PR.fireball!, p.x + nx, p.y, p.z + nz, nx * 3, 2, nz * 3, 0.3, 3 * k);
  // armour slabs (big, slow, tumbling) + brass shrapnel
  api.debris.spawn(p.x + nx, p.y, p.z + nz, Math.round(8 * k), 10 * k, PLATE, 1.1, 0.5, 1.2, 3.6);
  api.debris.spawn(p.x + nx, p.y, p.z + nz, Math.round(22 * k), 16, BRASS, 0.35, 0.9, 1.0, 2.2);
  for (let i = 0; i < 40 * k; i++) { // spray blown outward from the plate face
    const a = ny + (Math.random() - 0.5) * 1.6;
    const sp = 8 + Math.random() * 22;
    api.particles.emit(i % 2 ? PR.hotSpark! : PR.ember!, p.x, p.y + (Math.random() - 0.5) * 2, p.z, Math.sin(a) * sp, 2 + Math.random() * 10, Math.cos(a) * sp, 0.5 + Math.random() * 0.6, 1.2);
  }
  api.particles.burst(PR.fire!, Math.round(26 * k), p.x + nx, p.y, p.z + nz, 2, 9, 0.7, { up: 0.6, jitter: 1.5 });
  api.smoke.burst(PR.darkSmoke!, Math.round(14 * k), p.x + nx, p.y, p.z + nz, 1, 5, 2.2, { up: 0.8, jitter: 2 });
  api.ground.ring(x, z, 2, 11 * k, 0.55, 0xffb060, 1.8, 0.9);
  api.lights.flash(p.x, p.y + 1, p.z, 0xffa040, 2200 * k, 0.4, 40);
  api.postFlash(last ? 0.3 : 0.16, 0xffe0b0);
  api.chroma(last ? 0.014 : 0.008);
  api.addTrauma(last ? 0.7 : 0.45, x, z);
  api.kick(nx * 7 * k, 3 * k, nz * 7 * k);
  // molten drip from the open socket for a moment
  for (let i = 1; i <= 6; i++) {
    api.after(i * 0.12, () => {
      const q = world(api.enemies.yawOf(id), x, z, slot.x, slot.y, slot.z, v);
      api.particles.burst(PR.ember!, 5, q.x, q.y, q.z, 2, 6, 0.6, { up: 0.2 });
      api.smoke.emit(PR.darkSmoke!, q.x, q.y + 0.5, q.z, 0, 2, 0, 1.6, 0.9);
    });
  }
  if (last) { // the core flares as it is laid bare
    const c = world(yaw, x, z, COLOSSUS_CORE.x, COLOSSUS_CORE.y, COLOSSUS_CORE.z + 0.8, v);
    api.particles.emit(PR.flash!, c.x, c.y, c.z, 0, 0, 0, 0.2, 7);
    api.particles.burst(PR.hotSpark!, 60, c.x, c.y, c.z, 10, 30, 0.7, { up: 0.5 });
    api.ground.ring(x, z, 3, 20, 0.9, 0xffe0b0, 1.6, 1.4);
  }
}

function podLaunch(api: FxApi, id: number, x: number, z: number, tx: number, tz: number): void {
  const yaw = api.enemies.yawOf(id);
  const m = COLOSSUS_MORTARS[Math.floor(Math.random() * COLOSSUS_MORTARS.length)]!;
  const o = world(yaw, x, z, m.x, m.y, m.z, v).clone();
  const PR = api.PR;
  api.particles.emit(PR.muzzle!, o.x, o.y, o.z, 0, 0, 0, 0.1, 3);
  api.particles.burst(PR.hotSpark!, 14, o.x, o.y, o.z, 6, 16, 0.3, { up: 1.2 });
  api.smoke.burst(PR.smoke!, 14, o.x, o.y, o.z, 1, 5, 1.6, { up: 1.2, jitter: 1 });
  api.lights.flash(o.x, o.y, o.z, MOLTEN, 700, 0.2, 20);
  api.addTrauma(0.08, x, z);
  // the pod: a glowing slug on a high arc with a smoke trail (particles stepped along the path)
  const T = COLOSSUS_CYCLE.podFlight;
  const apex = 14 + Math.hypot(tx - o.x, tz - o.z) * 0.25;
  const steps = 22;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    api.after(u * T, () => {
      const px = o.x + (tx - o.x) * u;
      const pz = o.z + (tz - o.z) * u;
      const py = o.y + (0 - o.y) * u + apex * 4 * u * (1 - u);
      api.particles.emit(PR.fireball!, px, py, pz, 0, 0, 0, 0.12, 1.3);
      api.particles.emit(PR.ember!, px, py, pz, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, 0.5, 1.4);
      api.smoke.emit(PR.smoke!, px, py, pz, 0, 0.5, 0, 1.4, 0.9);
    });
  }
  api.after(T, () => { // landing: dust, a cracked ring and the pod bursting open
    api.explosion(tx, 0.2, tz, 2.5, 0.9, { debrisColor: HULL });
    api.smoke.burst(PR.sand!, 24, tx, 0.5, tz, 3, 10, 1.2, { up: 0.6, jitter: 1.5 });
    api.debris.spawn(tx, 0.8, tz, 10, 9, HULL, 0.45, 0.6, 1.1, 2.0); // pod casing petals
    api.ground.ring(tx, tz, 0.6, 5, 0.4, 0xd9a066, 1.0, 0.6);
    api.addTrauma(0.12, tx, tz);
  });
}

function death(api: FxApi, e: DeathEvent, pos: THREE.Vector3): void {
  const { x, z } = pos;
  const yaw = api.enemies.yawOf(e.id);
  const PR = api.PR;
  colossusCollapse(x, z, yaw);
  api.stop(220, true);
  api.hitstop.slowmo(0.2, 3.2);
  api.postFlash(0.35, 0xfff0d0);
  api.chroma(0.016);
  api.addTrauma(0.7, x, z);
  api.kick(0, 6, 0);
  const c0 = world(yaw, x, z, COLOSSUS_CORE.x, COLOSSUS_CORE.y, COLOSSUS_CORE.z + 0.5, v).clone();
  api.particles.emit(PR.flash!, c0.x, c0.y, c0.z, 0, 0, 0, 0.15, 8);
  api.particles.burst(PR.hotSpark!, 80, c0.x, c0.y, c0.z, 12, 36, 0.6, { up: 0.6 });
  api.lights.flash(c0.x, c0.y, c0.z, 0xfff0d0, 3000, 0.5, 60);

  // 1) chain explosions across hull and legs while it shudders and buckles
  const spots: [number, number, number][] = [
    [2.6, 8.8, 2.8], [-2.4, 7.2, 1.0], [0.8, 11.4, -1.2], [-3.0, 8.2, -2.6], [3.1, 6.6, -1.8], [0, 9.8, 3.2],
    [-1.5, 12.2, -0.4], [2.0, 10.2, -3.4], [-2.9, 9.6, 2.6], [1.2, 6.0, 0.6], [0, 12.6, -3.2], [-0.8, 7.0, -3.5],
  ];
  spots.forEach(([lx, ly, lz], i) => {
    api.after(0.1 + i * 0.13, () => {
      const drop = Math.max(0, (0.1 + i * 0.13 - COLLAPSE.buckle * 0.6)) * 2.5;
      const q = world(yaw, x, z, lx, ly, lz, v);
      api.explosion(q.x, Math.max(0.8, q.y - drop), q.z, 3.2, 1.2, { scorch: false, debrisColor: HULL });
      api.debris.spawn(q.x, Math.max(0.8, q.y - drop), q.z, 10, 13, i % 3 ? HULL : PLATE, 0.6, 0.8, 1.1, 2.6);
      api.addTrauma(0.18, x, z);
    });
  });
  // 2) the knees blow out
  for (const [lx, lz] of [[5.0, 2.3], [-5.0, 2.3], [5.0, -2.3], [-5.0, -2.3]] as const) {
    api.after(COLLAPSE.buckle * 0.55 + Math.random() * 0.2, () => {
      const q = world(yaw, x, z, lx, 7.6, lz, v);
      api.explosion(q.x, q.y - 1.5, q.z, 2.6, 1.0, { scorch: false, debrisColor: HULL });
      api.particles.burst(PR.hotSpark!, 24, q.x, q.y - 1.5, q.z, 8, 22, 0.4, { up: 0.6 });
    });
  }
  // 3) belly slam: shockwave, dust wall, everything shakes
  api.after(COLLAPSE.fall, () => {
    api.smoke.burst(PR.sand!, 140, x, 1, z, 8, 26, 2.0, { up: 0.5, jitter: 7, lifeVar: 0.8 });
    api.smoke.burst(PR.dust!, 60, x, 0.5, z, 10, 24, 1.6, { up: 0.1, jitter: 6 });
    api.debris.spawn(x, 1.5, z, 50, 18, 0x6b4a3a, 0.8, 0.3, 1.2, 3.0);
    api.ground.ring(x, z, 3, 22, 0.9, 0xffd9a0, 1.8, 1.6);
    api.ground.ring(x, z, 2, 30, 1.3, 0xd9a066, 0.8, 2.4);
    api.ground.scorch(x, z, 9, 9, yaw, 0, 40, 0.6, 0.55);
    api.addTrauma(0.9, x, z);
    api.kick(0, -9, 0);
    api.stop(90, true);
  });
  // 4) the core goes up: white-hot pillar, the biggest blast in the game
  api.after(COLLAPSE.fall + 0.45, () => {
    api.postFlash(0.7, 0xfff4e0);
    api.chroma(0.024);
    api.stop(160, true);
    api.explosion(x, 1.2, z, 13, 5, {});
    api.particles.emit(PR.flash!, x, 3, z, 0, 0, 0, 0.3, 16);
    for (let i = 0; i < 16; i++) api.particles.emit(PR.column!, x, 2 + i * 2.2, z, 0, 9 + i * 0.5, 0, 0.9, 1.6 - i * 0.05);
    api.particles.burst(PR.hotSpark!, 220, x, 2, z, 18, 60, 1.0, { up: 1.1 });
    api.particles.burst(PR.fire!, 120, x, 2, z, 4, 20, 1.2, { up: 1.2, jitter: 5 });
    for (let i = 0; i < 80; i++) {
      api.particles.emit(i % 2 ? PR.moteO! : PR.moteB!, x, 3, z, (Math.random() - 0.5) * 22, 12 + Math.random() * 18, (Math.random() - 0.5) * 22, 4, 1.4, 0.9 + Math.random() * 0.9);
    }
    api.debris.spawn(x, 3, z, 70, 24, HULL, 0.7, 1, 1.3, 3.4);
    api.debris.spawn(x, 3, z, 16, 14, PLATE, 1.2, 0.6, 1.5, 4.0);
    api.smoke.burst(PR.darkSmoke!, 60, x, 3, z, 2, 12, 3.4, { up: 1.2, jitter: 7 });
    api.ground.ring(x, z, 4, 40, 1.4, 0xfff0d0, 2.2, 2.2);
    api.ground.scorch(x, z, 14, 14, 0, 0, 50, 1.6);
    api.lights.flash(x, 8, z, 0xfff0d0, 6000, 1.0, 90);
    api.addTrauma(1.0, x, z);
    api.kick(0, 12, 0);
  });
  // 5) the wreck burns
  api.after(COLLAPSE.fall + 1.0, () => {
    for (let i = 0; i < 5; i++) {
      const q = world(yaw, x, z, (Math.random() - 0.5) * 7, 0, (Math.random() - 0.5) * 8, v);
      api.debris.wreck(q.x, q.z, 14 + Math.random() * 6);
    }
  });
}

export const COLOSSUS_FX: EnemyFx = {
  onEvent(api, ev) {
    if (ev.t === 'plateBreak') plateBreak(api, ev.id, ev.plate, ev.x, ev.z);
    else if (ev.t === 'podLaunch') podLaunch(api, ev.id, ev.x, ev.z, ev.tx, ev.tz);
  },
  onDeath: death,
};

// Rail Driver fx (PHASE3 §P3-B). The shot is the event: a three-layer beam (wide flash, white-hot core, lingering
// ionised streak), a spark curtain shed along the whole line, a punch of sparks through every pierced body, a
// shockwave ring and back-blast at the breech, a scorched groove on the ground, camera trauma + chromatic kick and a
// short hit-stop that grows with the number pierced (rate-limited so a rail battery never stutters the game).
// Shockline's strip burns with violet plasma flames along the segment for its lifetime.
import * as THREE from 'three';
import { groundHeight } from '../../render/terrain';
import { preset } from '../particles';
import type { ProjectileFx, TurretFx } from './types';

const mz = new THREE.Vector3();
const tp = new THREE.Vector3();

const COL = { base: 0xff5a7a, skewer: 0xff6a1f, shock: 0xc07bff } as const;
const railSpark = preset(0xffffff, 0xff3a6a, { i0: 7, i1: 3, s0: 0.42, s1: 0.06, drag: 2.2, grav: -16, stretch: 0.08 });
const plasma = preset(0xf0d8ff, 0x7a2cff, { i0: 3, i1: 1.2, s0: 1.0, s1: 0.3, drag: 2.6, grav: 6 });
const plasmaEmber = preset(0xffe8ff, 0xa040ff, { i0: 5, i1: 2, s0: 0.22, s1: 0.05, drag: 1.2, grav: 4, stretch: 0.03 });

/** Hit-stop spacing (ms of wall time) so several rails firing together do not chain freezes. */
const STOP_GAP_MS = 320;
let lastStop = -1e9;

export const RAIL_FX: TurretFx = {
  onFire(api, e) {
    if (!api.turrets.fire(e.turretId, mz)) return;
    const t = api.turretById(e.turretId);
    const lvl4 = t?.level === 4;
    const skewer = lvl4 && e.branch === 'A';
    const shock = lvl4 && e.branch === 'B';
    const col = shock ? COL.shock : skewer ? COL.skewer : COL.base;
    const k = skewer ? 1.45 : shock ? 1.2 : 1;
    const ey = 1.1;
    const p = api.particles;
    // beam layers
    api.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 2.4 * k, 0.1, col, 4.5, 1.0);
    api.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 0.42 * k, 0.16, 0xffffff, 11, 0.25);
    api.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 1.1 * k, 0.95, col, 0.75, 1.0);
    if (skewer) api.beam(mz.x, mz.y, mz.z, e.tx, ey, e.tz, 3.6, 0.06, 0xffe0c0, 3, 1.0);
    // spark curtain along the line
    const dx = e.tx - mz.x;
    const dz = e.tz - mz.z;
    const len = Math.hypot(dx, dz) || 1;
    const n = Math.min(16, Math.floor(len / 2.2));
    for (let i = 0; i < n && api.budget.spark > 0; i++) {
      const f = (i + Math.random()) / n;
      const x = mz.x + dx * f;
      const y = mz.y + (ey - mz.y) * f;
      const z = mz.z + dz * f;
      p.burst(railSpark, 3, x, y, z, 2, 9, 0.4, { up: 0.5, jitter: 0.3 });
      api.budget.spark -= 3;
      if (i % 3 === 0 && api.budget.smoke > 0) {
        api.smoke.emit(api.PR.dust, x, 0.3, z, (Math.random() - 0.5) * 3, 1.2, (Math.random() - 0.5) * 3, 0.9, 0.8);
        api.budget.smoke--;
      }
    }
    // punch-through on every pierced body
    for (const id of e.targetIds) {
      const q = api.enemyPos(id, e.tx, e.tz, tp);
      p.emit(api.PR.flash, q.x, q.y + 0.4, q.z, 0, 0, 0, 0.06, 1.3 * k);
      p.burst(api.PR.lanceSpark, 8, q.x, q.y + 0.4, q.z, 6, 20, 0.35, { up: 0.3, spread: 0.6 });
      p.burst(railSpark, 6, q.x, q.y + 0.4, q.z, 10, 28, 0.25, { up: 0.2 });
    }
    // breech: muzzle flash, shockwave ring, back-blast smoke
    p.emit(api.PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.1, 3 * k);
    p.emit(api.PR.flash, mz.x, mz.y, mz.z, 0, 0, 0, 0.07, 2.4 * k);
    api.ground.ring(e.x, e.z, 0.8, 5.5 * k, 0.32, col, 2.2, 0.5);
    const ux = dx / len;
    const uz = dz / len;
    for (let i = 0; i < 8 && api.budget.smoke > 0; i++, api.budget.smoke--) {
      const side = (Math.random() - 0.5) * 6;
      api.smoke.emit(api.PR.smoke, mz.x, mz.y, mz.z, -ux * (2 + Math.random() * 5) - uz * side, 0.8 + Math.random() * 1.5, -uz * (2 + Math.random() * 5) + ux * side, 1.3, 1.1);
    }
    if (api.budget.lights > 0) {
      api.lights.flash(mz.x, mz.y + 0.8, mz.z, col, 700 * k, 0.12, 26);
      api.budget.lights--;
    }
    // scorched groove along the shot
    const gx = e.tx - e.x;
    const gz = e.tz - e.z;
    const glen = Math.hypot(gx, gz);
    api.ground.scorch(e.x + gx * 0.55, e.z + gz * 0.55, glen * 0.45, 0.45 * k, -Math.atan2(gz, gx), 1, 9, 1.5, 0.55);
    // game feel: kick, chroma, a flash tint and a hit-stop that scales with the skewer count
    const hits = e.targetIds.length;
    api.addTrauma(0.14 + Math.min(0.22, hits * 0.035) + (skewer ? 0.08 : 0), e.x, e.z);
    api.chroma(0.25 + Math.min(0.35, hits * 0.06));
    api.postFlash(0.07 + (skewer ? 0.05 : 0), col);
    const now = performance.now();
    if (hits > 0 && now - lastStop > STOP_GAP_MS) {
      lastStop = now;
      api.stop(hits >= 4 ? 75 : hits >= 2 ? 50 : 30);
    }
    if (shock) {
      // ignition flare along the strip
      for (let i = 0; i < 10 && api.budget.spark > 0; i++, api.budget.spark -= 2) {
        const f = Math.random();
        p.burst(plasma, 2, e.x + gx * f, 0.5, e.z + gz * f, 1, 5, 0.5, { up: 1.5, jitter: 0.6 });
      }
    }
  },
};

const litStrips = new Set<number>();

export const RAIL_STRIP_FX: ProjectileFx = {
  trail(api, pr) {
    const dx = pr.tx - pr.ox;
    const dz = pr.tz - pr.oz;
    const len = Math.hypot(dx, dz);
    if (!litStrips.has(pr.id)) {
      litStrips.add(pr.id);
      if (litStrips.size > 256) litStrips.clear();
      const w = pr.stats.strip?.width ?? 1.5;
      api.ground.scorch(pr.ox + dx * 0.5, pr.oz + dz * 0.5, len * 0.5, w * 0.7, -Math.atan2(dz, dx), 1, (pr.flightTime || 3) + 4, 2.4, 0.6);
    }
    const fade = Math.max(0, 1 - pr.t / (pr.flightTime || 3));
    const n = Math.ceil((len / 10) * fade);
    for (let i = 0; i < n && api.budget.spark > 0; i++) {
      if (Math.random() > 0.55) continue;
      const f = Math.random();
      const x = pr.ox + dx * f + (Math.random() - 0.5) * 1.2;
      const z = pr.oz + dz * f + (Math.random() - 0.5) * 1.2;
      const y = groundHeight(x, z) + 0.2;
      api.particles.emit(plasma, x, y, z, (Math.random() - 0.5) * 0.8, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 0.8, 0.45, 0.9 + fade * 0.6);
      if (Math.random() < 0.3) api.particles.emit(plasmaEmber, x, y, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, 0.8, 1);
      api.budget.spark--;
    }
    if (Math.random() < 0.15 * fade && api.budget.smoke > 0) {
      const f = Math.random();
      api.smoke.emit(api.PR.darkSmoke, pr.ox + dx * f, 0.6, pr.oz + dz * f, 0, 1.2, 0, 1.4, 0.7);
      api.budget.smoke--;
    }
  },
  onExplode(_api, _e) { /* the strip just burns out (flames fade in trail) */ },
};

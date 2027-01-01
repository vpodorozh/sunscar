// Mine Layer fx (PHASE3 §P3-B). Seeding: the launcher squashes and coughs smoke, the mine lobs (projectile model) and
// lands with a dust ring; armed mines blink. Detonation: a ground-hugging blast with a dirt geyser, shrapnel debris and
// a scorch crater. Chains are what sell it: each blast within CHAIN_GAP_MS and CHAIN_LINK of the previous one draws a
// bright fuse arc between the two, grows bigger, shakes harder, tints the screen and (from the third link) lands a
// short hit-stop. Cluster mines pop small and fast; Tremor charges slam a wide seismic shockwave.
import * as THREE from 'three';
import { MINE_ARM_TIME } from '../../sim/data/turrets/mine';
import { groundHeight } from '../../render/terrain';
import { preset } from '../particles';
import type { ProjectileFx, TurretFx } from './types';

const ACCENT = 0xb8ff5a;
const mz = new THREE.Vector3();
const blink = preset(0xffffff, 0xff3030, { i0: 5, i1: 2, s0: 0.7, s1: 0.2, drag: 0, grav: 0 });
const fuse = preset(0xffffff, 0xd8ff80, { i0: 6, i1: 2.5, s0: 0.35, s1: 0.05, drag: 2, grav: -14, stretch: 0.05 });

/** A blast within this time and distance of an earlier one counts as the next chain link. */
const CHAIN_GAP_MS = 450;
const CHAIN_LINK = 8;
const STOP_GAP_MS = 260;

interface Blast { x: number; z: number; t: number; depth: number }
const recent: Blast[] = [];
let lastStop = -1e9;

function chainOf(x: number, z: number, now: number): Blast | null {
  let best: Blast | null = null;
  let bd = CHAIN_LINK * CHAIN_LINK;
  for (let i = recent.length - 1; i >= 0; i--) {
    const b = recent[i]!;
    if (now - b.t > CHAIN_GAP_MS) { recent.splice(i, 1); continue; }
    const d2 = (b.x - x) ** 2 + (b.z - z) ** 2;
    if (d2 > 0.01 && d2 <= bd) { bd = d2; best = b; }
  }
  return best;
}

export const MINE_FX: TurretFx = {
  onEvent(api, e) {
    if (e.t !== 'mineSeed') return;
    if (api.turrets.fire(e.turretId, mz)) {
      api.particles.emit(api.PR.muzzle, mz.x, mz.y, mz.z, 0, 0, 0, 0.06, 1.1);
      if (api.budget.smoke > 0) {
        api.smoke.burst(api.PR.smoke, 4, mz.x, mz.y, mz.z, 0.5, 2.5, 0.9, { up: 2 });
        api.budget.smoke -= 4;
      }
    }
    const { x, z } = e;
    api.after(MINE_ARM_TIME, () => {
      api.ground.ring(x, z, 0.2, 2.2, 0.35, ACCENT, 1.4, 0.3);
      api.smoke.burst(api.PR.dust, 5, x, groundHeight(x, z) + 0.2, z, 2, 5, 0.6, { up: 0.15 });
      api.particles.burst(fuse, 4, x, groundHeight(x, z) + 0.3, z, 2, 6, 0.25, { up: 1 });
    });
  },
};

export const MINE_CHARGE_FX: ProjectileFx = {
  trail(api, pr, y) {
    if (pr.t < pr.flightTime) {
      if (Math.random() < 0.5) api.particles.emit(api.PR.ember, pr.x, y, pr.z, 0, 0, 0, 0.25, 1.4);
      return;
    }
    // armed: slow red blink, quicker when fused by a neighbour's blast
    const fused = (pr.data?.fuse ?? 0) > 0;
    if (Math.random() < (fused ? 0.5 : 0.012)) {
      api.particles.emit(fused ? fuse : blink, pr.x, y + 0.25, pr.z, 0, fused ? 3 : 0, 0, fused ? 0.15 : 0.12, fused ? 1.2 : 0.8);
    }
  },
  onExplode(api, e) {
    const now = performance.now();
    const prev = chainOf(e.x, e.z, now);
    const depth = prev ? Math.min(6, prev.depth + 1) : 0;
    recent.push({ x: e.x, z: e.z, t: now, depth });
    if (recent.length > 48) recent.shift();
    const y = groundHeight(e.x, e.z);
    const cluster = e.r < 2.8;
    const tremor = e.r >= 4;
    const grow = 1 + 0.2 * depth;
    const scale = (cluster ? 0.55 : tremor ? 1.5 : 0.95) * grow;
    // fuse arc from the mine that set this one off
    if (prev) {
      const h = 0.8;
      api.beam(prev.x, groundHeight(prev.x, prev.z) + h, prev.z, e.x, y + h, e.z, 0.5 + depth * 0.08, 0.22, ACCENT, 6, 0.5);
      api.beam(prev.x, groundHeight(prev.x, prev.z) + h, prev.z, e.x, y + h, e.z, 0.16, 0.12, 0xffffff, 9, 0.2);
    }
    api.explosion(e.x, y, e.z, Math.max(1, e.r), scale, { scorch: false, color: tremor ? 0xd9a066 : ACCENT, debrisColor: 0x5a4a3a });
    // dirt geyser + shrapnel
    if (api.budget.smoke > 0) {
      const n = Math.round((cluster ? 5 : 10) * grow);
      api.smoke.burst(api.PR.sand, n, e.x, y + 0.3, e.z, 2, cluster ? 7 : 11, 1.1, { up: 2.6, jitter: e.r * 0.3 });
      api.budget.smoke -= n;
    }
    if (api.budget.debris > 0) {
      const n = Math.round((cluster ? 3 : 6) + depth * 2);
      api.debris.spawn(e.x, y + 0.4, e.z, n, (cluster ? 8 : 11) * Math.sqrt(grow), 0x3b3f46, cluster ? 0.18 : 0.26, 1.0, 1.2, 1.8);
      api.budget.debris -= n;
    }
    api.particles.burst(fuse, Math.round(8 * grow), e.x, y + 0.5, e.z, 8, 22, 0.35, { up: 0.9 });
    api.ground.scorch(e.x, e.z, e.r * 0.85, e.r * 0.85, Math.random() * 6.28, 0, 18, 1.2 + depth * 0.15, 0.55);
    api.ground.ring(e.x, e.z, 0.4, e.r * (1.8 + depth * 0.2), 0.35, ACCENT, 1.4 + depth * 0.3, 0.45);
    // game feel
    api.addTrauma((cluster ? 0.05 : 0.1) + depth * 0.045 + (tremor ? 0.2 : 0), e.x, e.z);
    if (depth >= 2) { api.postFlash(Math.min(0.3, 0.05 * depth), 0xe8ffb0); api.chroma(0.15 + depth * 0.05); }
    if ((depth >= 3 || e.kills >= 4 || tremor) && now - lastStop > STOP_GAP_MS) {
      lastStop = now;
      api.stop(tremor ? 60 : 30 + Math.min(4, depth) * 8);
    }
    if (tremor) {
      // seismic slam: wide sand shockwave rings and a dust wall
      api.ground.ring(e.x, e.z, 1, e.r * 3.2, 0.7, 0xd9a066, 1.1, 1.3);
      api.ground.ring(e.x, e.z, 0.5, e.r * 2.2, 0.45, 0xffe0a0, 1.6, 0.6);
      for (let i = 0; i < 16 && api.budget.smoke > 0; i++, api.budget.smoke--) {
        const a = (i / 16) * Math.PI * 2;
        api.smoke.emit(api.PR.dust, e.x + Math.cos(a) * 1.5, y + 0.3, e.z + Math.sin(a) * 1.5, Math.cos(a) * 9, 1.2, Math.sin(a) * 9, 1.1, 1.3);
      }
    }
  },
};

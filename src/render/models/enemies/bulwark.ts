// Bulwark render model (PHASE3 §P3-C). A broad, low siege crawler on four stub legs with two projector pylons up
// front and stacked armour plates on its back: the widest ground silhouette. Its energy wall (sim e.data.wall) is a
// curved cyan barrier wrapped around the front: it dims as the wall weakens, flares on every absorbed hit and is gone
// once broken (the shatter itself is fx/kinds/bulwark.ts).
import * as THREE from 'three';
import { ENEMY_CAP } from '../../../sim/constants';
import { Geo, P } from '../../geometry/geo';
import type { EnemyModel, EnemyParts } from '../types';
import { K, PartBatch, energyMaterial, paint } from './p3cKit';

const CYAN = 0x6ae0ff;
const WALL_R = 3.0;
const WALL_H = 2.7;
const WALL_ARC = 1.95; // radians
const WALL_APEX = 2.05; // z of the wall's front

function arc(r: number, h: number, y: number, hex: number, k: number, radial = 14, rows = 1): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, radial, rows, true, -WALL_ARC / 2, WALL_ARC);
  g.translate(0, y, WALL_APEX - r);
  return paint(g, hex, k);
}

function wallGeometry(): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [arc(WALL_R, WALL_H, WALL_H / 2, CYAN, 0.13, 14, 4)];
  for (let i = 1; i <= 4; i++) list.push(arc(WALL_R + 0.01, 0.05, (i / 5) * WALL_H, CYAN, 0.7));
  list.push(arc(WALL_R + 0.02, 0.12, WALL_H - 0.06, 0xd8fbff, 1.2)); // bright top edge
  list.push(arc(WALL_R + 0.02, 0.1, 0.05, CYAN, 1.0));
  for (let i = 0; i <= 6; i++) { // vertical ribs
    const a = -WALL_ARC / 2 + (i / 6) * WALL_ARC;
    const rib = new THREE.PlaneGeometry(0.06, WALL_H).translate(0, WALL_H / 2, 0).rotateY(a);
    rib.translate(Math.sin(a) * (WALL_R + 0.015), 0, Math.cos(a) * (WALL_R + 0.015) + WALL_APEX - WALL_R);
    list.push(paint(rib, CYAN, 0.6));
  }
  let n = 0;
  for (const g of list) n += g.attributes.position!.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position!.array as Float32Array, o * 3);
    col.set(g.attributes.color!.array as Float32Array, o * 3);
    o += g.attributes.position!.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

interface WallSeen { wall: number; hitT: number; frame: number }

function bulwarkParts(scene: THREE.Scene): EnemyParts {
  const walls = new PartBatch(scene, wallGeometry(), energyMaterial(), ENEMY_CAP, { flash: false, order: 13 });
  const seen = new Map<number, WallSeen>();
  let frame = 0;
  return {
    begin() {
      frame++;
      walls.begin();
      if (frame % 120 === 0) for (const [id, v] of seen) if (frame - v.frame > 60) seen.delete(id);
    },
    put(e, body, _color, _flash, time) {
      const wall = e.data?.wall ?? 0;
      const max = e.data?.wallMax ?? 0;
      if (wall <= 0 || max <= 0) return;
      let st = seen.get(e.id);
      if (!st) { st = { wall, hitT: -1, frame }; seen.set(e.id, st); }
      if (wall < st.wall - 1e-6) st.hitT = time;
      st.wall = wall;
      st.frame = frame;
      const frac = wall / max;
      const hit = st.hitT >= 0 ? Math.max(0, 1 - (time - st.hitT) / 0.18) : 0;
      // weak walls flicker; hits flare
      const flicker = frac < 0.35 ? 0.55 + 0.45 * Math.abs(Math.sin(time * 23 + e.id)) : 0.9 + 0.1 * Math.sin(time * 9 + e.id);
      const k = (0.35 + 0.65 * frac) * flicker + hit * 1.6;
      const sway = 1 + Math.sin(time * 4 + e.id) * 0.015 + hit * 0.04;
      K.m.multiplyMatrices(body, K.m2.makeScale(sway, 1, sway));
      walls.add(K.m, K.c.setRGB(k * (1 + hit * 0.5), k, k));
    },
    end: () => walls.end(),
  };
}

export const BULWARK_MODEL: EnemyModel = {
  geometry(): THREE.BufferGeometry {
    const g = new Geo();
    // broad hull on four stub legs
    g.box(2.5, 0.9, 2.2, { y: 0.95, color: P.chitin });
    g.wedge(2.3, 0.7, 0.35, 2.0, { y: 1.4, color: P.body });
    for (const [x, z] of [[1.05, 0.75], [-1.05, 0.75], [1.05, -0.75], [-1.05, -0.75]] as const) {
      g.box(0.5, 0.8, 0.6, { x, y: 0.4, z, color: P.body });
      g.box(0.7, 0.14, 0.8, { x, y: 0.07, z, color: P.metal });
    }
    // stacked armour plates on the back (they shatter on death)
    g.box(2.2, 0.35, 0.9, { y: 1.75, z: -0.6, color: P.armor });
    g.box(1.8, 0.35, 0.8, { y: 2.05, z: -0.7, color: 0x7c6250 });
    g.box(2.0, 0.08, 0.1, { y: 1.93, z: -0.15, color: P.seam, glow: 0.9 });
    // front projector pylons + emitter lenses
    for (const side of [1, -1]) {
      g.box(0.35, 2.2, 0.4, { x: side * 1.2, y: 1.5, z: 1.0, color: P.metal });
      g.cyl(0.2, 0.2, 0.12, 8, { x: side * 1.2, y: 2.35, z: 1.22, rx: Math.PI / 2, color: CYAN, glow: 1.6 });
      g.cyl(0.2, 0.2, 0.12, 8, { x: side * 1.2, y: 1.1, z: 1.22, rx: Math.PI / 2, color: CYAN, glow: 1.2 });
    }
    // cockpit slit
    g.box(0.9, 0.5, 0.5, { y: 1.55, z: 0.95, color: P.chitin });
    g.box(0.7, 0.1, 0.1, { y: 1.65, z: 1.21, color: P.seam, glow: 1 });
    return g.build();
  },
  tint: 0xe4ecff,
  scale: 1.2,
  bob: (ph) => Math.abs(Math.sin(ph * 2.4)) * 0.08, // ponderous
  parts: (scene) => bulwarkParts(scene),
};

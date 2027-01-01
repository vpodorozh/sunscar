// Procedural merged-primitive geometry: turrets (per level/branch), enemies, props. Forward = +Z.
// Every geometry carries `color` (albedo), `glow` (emissive mask 0..1) and `recoil` (0/1) attributes,
// consumed by render/materials.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Branch, EnemyType, TurretType } from '../../sim/types';

export interface Xf { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; color: number; glow?: number; recoil?: number }

const tmpColor = new THREE.Color();

export class Geo {
  private parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, o: Xf): this {
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    if (o.rz) g.rotateZ(o.rz);
    g.translate(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    const ng = g.index ? g.toNonIndexed() : g;
    const n = ng.attributes.position!.count;
    tmpColor.setHex(o.color);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n).fill(o.glow ?? 0);
    const rec = new Float32Array(n).fill(o.recoil ?? 0);
    for (let i = 0; i < n; i++) { col[i * 3] = tmpColor.r; col[i * 3 + 1] = tmpColor.g; col[i * 3 + 2] = tmpColor.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ng.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    ng.setAttribute('recoil', new THREE.BufferAttribute(rec, 1));
    ng.deleteAttribute('uv');
    ng.deleteAttribute('normal');
    this.parts.push(ng);
    return this;
  }

  box(w: number, h: number, d: number, o: Xf): this { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  cyl(rt: number, rb: number, h: number, seg: number, o: Xf): this { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), o); }
  /** cylinder lying along +Z (barrels) */
  tube(r: number, len: number, seg: number, o: Xf, r2 = r): this {
    const g = new THREE.CylinderGeometry(r2, r, len, seg);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, len / 2);
    return this.add(g, o);
  }
  sphere(r: number, o: Xf, detail = 0): this { return this.add(new THREE.IcosahedronGeometry(r, detail), o); }
  octa(r: number, o: Xf): this { return this.add(new THREE.OctahedronGeometry(r, 0), o); }
  torus(r: number, t: number, o: Xf, seg = 12): this {
    const g = new THREE.TorusGeometry(r, t, 4, seg);
    g.rotateX(Math.PI / 2);
    return this.add(g, o);
  }
  /** wedge: box whose top face slopes from front height hf to back height hb */
  wedge(w: number, hb: number, hf: number, d: number, o: Xf): this {
    const g = new THREE.BoxGeometry(w, 1, d);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const z = p.getZ(i);
      const top = z > 0 ? hf : hb;
      p.setY(i, y > 0 ? top : 0);
    }
    return this.add(g, o);
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('merge failed');
    g.computeVertexNormals(); // non-indexed → flat faceted normals
    g.computeBoundingSphere();
    return g;
  }
}

// ---------- palette for geometry ----------
export const P = {
  metal: 0x3b3f46, dark: 0x1f2226, steel: 0x5b6068, plate: 0x7a6d5e, sand: 0xb08a62, sandDark: 0x8d6b4a,
  brass: 0xc79a4a, white: 0xf4efe6,
  body: 0x4a2c36, bodyHi: 0x7a4856, seam: 0xff2e4d, chitin: 0x5c3844, armor: 0x8a7060, shield: 0x6ae0ff,
};

export const TURRET_ACCENT: Record<TurretType, number> = {
  pulse: 0xffc46b, mortar: 0xff8a1f, arc: 0x7df3ff, lance: 0xffb070, flak: 0xffe14a, stasis: 0x3ad1ff,
};
export const BRANCH_ACCENT: Record<Branch, number> = { A: 0xff6a1f, B: 0xc07bff };

export interface TurretParts {
  head: THREE.BufferGeometry;
  headY: number;
  yaw: boolean; // head tracks targets
  /** muzzle points in head-local space (alternated per shot) */
  muzzles: THREE.Vector3[];
  /** visual recoil distance (u) */
  recoil: number;
  glowColor: number;
  height: number;
}

function pips(g: Geo, level: number, y: number, z: number, color: number): void {
  const n = Math.min(level, 4);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.42;
    g.box(0.28, 0.16, 0.12, { x, y, z, color, glow: 1 });
  }
}

/** Head geometry per type / level / branch (head-local; y = 0 at the yaw pivot). */
export function turretParts(type: TurretType, level: number, branch: Branch | null): TurretParts {
  const g = new Geo();
  const acc = branch ? BRANCH_ACCENT[branch] : TURRET_ACCENT[type];
  const L = level;
  const M = P.metal;
  const D = P.dark;
  const muzzles: THREE.Vector3[] = [];
  let headY = 1.4;
  let yaw = true;
  let recoil = 0.25;
  let height = 3;
  switch (type) {
    case 'pulse': {
      headY = 1.5; recoil = 0.25;
      g.wedge(2.2, 1.1, 0.7, 2.2, { y: -0.45, color: M });
      g.box(1.6, 0.35, 1.2, { y: 0.7, z: -0.3, color: D });
      g.box(2.4, 0.18, 0.5, { y: 0.1, z: -1.15, color: P.plate });
      pips(g, L, 0.55, -1.45, acc);
      if (branch === 'A') {
        // gatling: rotary cluster + drum
        g.cyl(0.75, 0.75, 1.2, 8, { x: 1.35, y: 0.1, z: -0.2, color: P.brass });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.tube(0.13, 3.0, 6, { x: Math.cos(a) * 0.36, y: 0.15 + Math.sin(a) * 0.36, z: 0.7, color: D, recoil: 1 });
        }
        g.tube(0.55, 0.5, 8, { y: 0.15, z: 0.9, color: M, recoil: 1 });
        g.tube(0.5, 0.25, 8, { y: 0.15, z: 3.5, color: acc, glow: 1, recoil: 1 });
        muzzles.push(new THREE.Vector3(0, 0.15, 3.8));
      } else if (branch === 'B') {
        // sabot: single heavy rail with muzzle brake
        g.box(0.9, 0.9, 1.6, { y: 0.2, z: 1.0, color: M, recoil: 1 });
        g.tube(0.26, 4.4, 8, { y: 0.2, z: 1.2, color: D, recoil: 1 });
        g.box(0.9, 0.5, 0.6, { y: 0.2, z: 5.4, color: M, recoil: 1 });
        g.box(0.2, 0.2, 3.0, { y: 0.62, z: 2.6, color: acc, glow: 1, recoil: 1 });
        muzzles.push(new THREE.Vector3(0, 0.2, 5.8));
      } else {
        const bz = 0.9;
        const rows = L >= 3 ? [0.32, -0.08] : [0.15];
        for (const y of rows) {
          for (const x of [-0.45, 0.45]) {
            g.tube(0.17, 2.6 + L * 0.2, 7, { x, y, z: bz, color: D, recoil: 1 });
            g.tube(0.22, 0.35, 7, { x, y, z: bz + 2.4 + L * 0.2, color: acc, glow: 0.9, recoil: 1 });
            muzzles.push(new THREE.Vector3(x, y, bz + 2.9 + L * 0.2));
          }
        }
        if (L >= 2) {
          g.box(0.45, 0.7, 1.3, { x: 1.35, y: 0.0, z: -0.2, color: P.plate });
          g.box(0.45, 0.7, 1.3, { x: -1.35, y: 0.0, z: -0.2, color: P.plate });
          g.box(1.3, 0.25, 1.2, { y: 0.35, z: 1.1, color: M, recoil: 1 });
        }
      }
      height = 2.6;
      break;
    }
    case 'mortar': {
      headY = 1.2; recoil = 0.6;
      g.box(2.8, 0.7, 2.8, { y: -0.1, color: M });
      g.box(3.2, 0.3, 0.6, { y: 0.2, z: -1.2, color: P.plate });
      pips(g, L, 0.45, -1.55, acc);
      const tilt = -0.75;
      const tubeAt = (x: number, r: number, len: number) => {
        const tg = new THREE.CylinderGeometry(r, r * 1.15, len, 10);
        tg.translate(0, len / 2, 0);
        tg.rotateX(-tilt);
        g.add(tg, { x, y: 0.3, z: -0.2, color: D, recoil: 1 });
        const ring = new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.25, 10);
        ring.translate(0, len - 0.1, 0);
        ring.rotateX(-tilt);
        g.add(ring, { x, y: 0.3, z: -0.2, color: acc, glow: 0.8, recoil: 1 });
        const mz = new THREE.Vector3(0, len, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -tilt);
        muzzles.push(new THREE.Vector3(x, 0.3 + mz.y, -0.2 + mz.z));
      };
      if (branch === 'A') {
        for (const x of [-0.75, 0, 0.75]) tubeAt(x, 0.32, 2.2);
        for (const x of [-0.38, 0.38]) {
          const tg = new THREE.CylinderGeometry(0.3, 0.34, 2.0, 8);
          tg.translate(0, 1.0, 0); tg.rotateX(-tilt);
          g.add(tg, { x, y: 0.95, z: -0.55, color: D, recoil: 1 });
        }
      } else if (branch === 'B') {
        tubeAt(0, 0.95, 2.8);
        g.box(0.35, 1.6, 2.2, { x: 1.15, y: 0.8, z: 0, color: P.plate });
        g.box(0.35, 1.6, 2.2, { x: -1.15, y: 0.8, z: 0, color: P.plate });
        g.box(2.6, 0.3, 0.4, { y: 1.5, z: 0.6, color: acc, glow: 0.7 });
      } else {
        tubeAt(0, 0.55 + L * 0.06, 2.0 + L * 0.2);
        if (L >= 2) {
          g.box(0.3, 1.2, 1.6, { x: 0.95, y: 0.6, z: 0, color: P.plate });
          g.box(0.3, 1.2, 1.6, { x: -0.95, y: 0.6, z: 0, color: P.plate });
        }
        if (L >= 3) g.box(2.2, 0.5, 0.9, { y: 0.45, z: -1.0, color: P.brass });
      }
      height = 3;
      break;
    }
    case 'arc': {
      headY = 0.6; yaw = false; recoil = 0;
      const h = 3.6 + L * 0.3;
      g.cyl(0.9, 1.2, 0.8, 8, { y: 0.4, color: M });
      g.cyl(0.32, 0.5, h, 8, { y: h / 2 + 0.6, color: D });
      const rings = branch ? 5 : 2 + L;
      for (let i = 0; i < rings; i++) {
        const y = 1.3 + (i / Math.max(1, rings - 1)) * (h - 1.4);
        g.torus(1.05 - i * 0.1, 0.13, { y, color: i % 2 ? P.brass : acc, glow: i % 2 ? 0 : 0.8 });
      }
      if (branch === 'A') {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          g.box(0.18, 2.2, 0.18, { x: Math.cos(a) * 0.9, y: h + 0.4, z: Math.sin(a) * 0.9, rz: Math.cos(a) * 0.35, rx: -Math.sin(a) * 0.35, color: M });
          g.sphere(0.32, { x: Math.cos(a) * 1.3, y: h + 1.5, z: Math.sin(a) * 1.3, color: acc, glow: 1 });
        }
        g.sphere(0.5, { y: h + 0.9, color: acc, glow: 1 });
        muzzles.push(new THREE.Vector3(0, h + 0.9, 0));
      } else if (branch === 'B') {
        g.sphere(1.0, { y: h + 1.0, color: acc, glow: 1.2 }, 1);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          g.box(0.14, 2.4, 0.14, { x: Math.cos(a) * 1.15, y: h + 1.0, z: Math.sin(a) * 1.15, color: D });
        }
        muzzles.push(new THREE.Vector3(0, h + 1.0, 0));
      } else {
        g.sphere(0.55, { y: h + 0.75, color: acc, glow: 1 }, 1);
        muzzles.push(new THREE.Vector3(0, h + 0.75, 0));
        if (L >= 3) {
          for (const x of [-1.25, 1.25]) {
            g.box(0.5, 1.6, 0.5, { x, y: 1.2, color: P.plate });
            g.box(0.3, 0.3, 0.3, { x, y: 2.15, color: acc, glow: 1 });
          }
        }
      }
      pips(g, L, 0.95, 1.05, acc);
      height = h + 1.5;
      break;
    }
    case 'lance': {
      headY = 1.7; recoil = 0.6;
      g.wedge(1.8, 1.3, 0.9, 2.4, { y: -0.55, z: -0.3, color: M });
      g.box(2.2, 0.5, 1.0, { y: -0.2, z: -1.4, color: P.plate });
      pips(g, L, 0.35, -1.95, acc);
      if (branch === 'B') {
        g.octa(0.9, { y: 0.3, z: 1.6, color: acc, glow: 1.2, recoil: 1 });
        g.box(0.2, 0.2, 2.2, { x: 0.7, y: 0.3, z: 0.9, color: D, recoil: 1 });
        g.box(0.2, 0.2, 2.2, { x: -0.7, y: 0.3, z: 0.9, color: D, recoil: 1 });
        muzzles.push(new THREE.Vector3(0, 0.3, 2.5));
      } else {
        const len = branch === 'A' ? 7.2 : 4.4 + L * 0.5;
        const rails = branch === 'A' ? [-0.55, 0, 0.55] : [-0.38, 0.38];
        for (const x of rails) {
          g.box(0.2, 0.42, len, { x, y: 0.2, z: len / 2 + 0.2, color: D, recoil: 1 });
          g.box(0.08, 0.1, len * 0.85, { x: x * 0.65, y: 0.2, z: len / 2 + 0.3, color: acc, glow: 1.2, recoil: 1 });
        }
        const fins = branch === 'A' ? 5 : L;
        for (let i = 0; i < fins; i++) {
          g.box(1.6 + (branch === 'A' ? 0.6 : 0), 0.08, 0.35, { y: 0.2, z: 0.8 + i * (len / (fins + 1)), color: P.steel, recoil: 1 });
        }
        g.box(0.5, 0.5, 0.5, { y: 0.2, z: 0.4, color: acc, glow: 1, recoil: 1 });
        if (branch === 'A') g.box(2.4, 1.0, 1.6, { y: 0.1, z: -0.6, color: P.brass });
        muzzles.push(new THREE.Vector3(0, 0.2, len + 0.3));
      }
      height = 2.4;
      break;
    }
    case 'flak': {
      headY = 1.5; recoil = 0.3;
      g.box(2.4, 1.3, 2.2, { y: 0.1, color: M });
      g.wedge(2.5, 0.4, 0.1, 0.8, { y: 0.75, z: 0.9, color: P.plate });
      pips(g, L, 0.55, -1.15, acc);
      const tilt = -0.45;
      const barrel = (x: number, y: number, r: number, len: number) => {
        const tg = new THREE.CylinderGeometry(r, r, len, 6);
        tg.translate(0, len / 2, 0);
        tg.rotateX(Math.PI / 2 + tilt);
        g.add(tg, { x, y, z: 0.6, color: D, recoil: 1 });
        const tip = new THREE.Vector3(0, len, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + tilt);
        g.add(new THREE.BoxGeometry(r * 2.6, r * 2.6, 0.2).rotateX(-tilt).translate(tip.x, tip.y, tip.z), { x, y, z: 0.6, color: acc, glow: 0.9, recoil: 1 });
        muzzles.push(new THREE.Vector3(x, y + tip.y, 0.6 + tip.z));
      };
      if (branch === 'B') {
        // seeker pods: two missile boxes with glowing tips
        for (const x of [-0.85, 0.85]) {
          g.box(1.1, 1.1, 1.8, { x, y: 0.9, z: 0.2, rx: tilt, color: P.plate });
          for (let i = 0; i < 4; i++) {
            const px = x + ((i % 2) - 0.5) * 0.5;
            const py = 0.9 + (Math.floor(i / 2) - 0.5) * 0.5;
            g.box(0.28, 0.28, 0.2, { x: px, y: py + 0.45, z: 1.15, rx: tilt, color: acc, glow: 1 });
          }
          muzzles.push(new THREE.Vector3(x, 1.5, 1.2));
        }
      } else {
        const n = branch === 'A' ? 8 : L >= 3 ? 6 : 4;
        const cols = n / 2;
        for (let i = 0; i < n; i++) {
          const x = ((i % cols) - (cols - 1) / 2) * 0.5;
          const y = 0.35 + Math.floor(i / cols) * 0.45;
          barrel(x, y, branch === 'A' ? 0.11 : 0.14, branch === 'A' ? 2.6 : 2.0);
        }
        if (L >= 2 || branch) {
          g.box(0.4, 1.1, 1.8, { x: 1.35, y: 0.1, z: 0, color: P.plate });
          g.box(0.4, 1.1, 1.8, { x: -1.35, y: 0.1, z: 0, color: P.plate });
        }
      }
      height = 2.6;
      break;
    }
    case 'stasis': {
      headY = 2.8; yaw = false; recoil = 0;
      g.octa(0.75, { color: acc, glow: 1.3 });
      const rings = branch ? 3 : L;
      for (let i = 0; i < rings; i++) {
        const tg = new THREE.TorusGeometry(1.35 + i * 0.45, 0.12, 4, 24);
        tg.rotateX(Math.PI / 2 + (i - (rings - 1) / 2) * 0.5);
        g.add(tg, { color: i === 0 ? acc : P.steel, glow: i === 0 ? 0.9 : 0 });
      }
      if (branch === 'A') {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.add(new THREE.ConeGeometry(0.2, 1.2, 4).rotateZ(-Math.PI / 2).rotateY(-a), { x: Math.cos(a) * 0.9, z: Math.sin(a) * 0.9, color: 0xd8f6ff, glow: 0.8 });
        }
      } else if (branch === 'B') {
        g.cyl(2.6, 2.2, 0.15, 16, { y: -0.9, color: P.steel });
        g.torus(2.5, 0.08, { y: -0.82, color: acc, glow: 1 }, 24);
      }
      muzzles.push(new THREE.Vector3(0, 0, 0));
      height = 4;
      break;
    }
  }
  return { head: g.build(), headY, yaw, muzzles, recoil, glowColor: acc, height };
}

/** Shared plinth under every turret. */
export function turretBaseGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(1.9, 2.15, 0.6, 8, { y: 0.3, ry: Math.PI / 8, color: P.dark });
  g.cyl(1.55, 1.75, 0.6, 8, { y: 0.85, ry: Math.PI / 8, color: P.metal });
  g.box(3.2, 0.35, 0.5, { y: 0.35, color: P.plate });
  g.box(0.5, 0.35, 3.2, { y: 0.35, color: P.plate });
  return g.build();
}

// ---------- enemies ----------

export const FLYER_ALTITUDE: Partial<Record<EnemyType, number>> = { flitwing: 6.5, gunship: 9 };

/** Enemy body geometry, origin at ground contact (flyers: body centre). */
export function enemyGeometry(type: EnemyType): THREE.BufferGeometry {
  const g = new Geo();
  const B = P.body;
  const C2 = P.chitin;
  const S = P.seam;
  switch (type) {
    case 'scuttler': {
      g.wedge(1.3, 0.75, 0.45, 1.6, { y: 0.25, color: C2 });
      g.box(0.9, 0.12, 0.18, { y: 0.62, z: 0.5, color: S, glow: 1 });
      for (const z of [-0.5, 0, 0.5]) {
        g.box(2.2, 0.14, 0.18, { y: 0.32, z, rz: 0, color: B });
      }
      g.box(0.5, 0.3, 0.5, { y: 0.45, z: 0.95, color: B });
      break;
    }
    case 'raider': {
      g.box(0.35, 1.0, 0.45, { x: 0.38, y: 0.5, color: B });
      g.box(0.35, 1.0, 0.45, { x: -0.38, y: 0.5, color: B });
      g.wedge(1.35, 1.1, 0.8, 1.0, { y: 1.0, color: C2 });
      g.box(1.8, 0.35, 0.7, { y: 1.95, z: -0.05, color: B });
      g.box(0.7, 0.55, 0.75, { y: 2.2, z: 0.2, color: C2 });
      g.box(0.6, 0.12, 0.1, { y: 2.25, z: 0.6, color: S, glow: 1 });
      g.box(0.22, 0.22, 1.0, { x: 0.75, y: 1.5, z: 0.5, color: P.metal });
      g.box(0.5, 0.08, 0.5, { y: 1.55, z: 0.52, color: S, glow: 0.7 });
      break;
    }
    case 'shieldbearer': {
      g.box(0.45, 1.0, 0.55, { x: 0.45, y: 0.5, color: B });
      g.box(0.45, 1.0, 0.55, { x: -0.45, y: 0.5, color: B });
      g.box(1.7, 1.3, 1.3, { y: 1.55, color: C2 });
      g.box(0.8, 0.6, 0.8, { y: 2.45, z: 0.1, color: B });
      g.box(0.7, 0.12, 0.1, { y: 2.5, z: 0.52, color: S, glow: 1 });
      // shoulder emitters (shield-blue)
      g.cyl(0.32, 0.38, 0.6, 6, { x: 1.05, y: 2.15, color: P.metal });
      g.cyl(0.32, 0.38, 0.6, 6, { x: -1.05, y: 2.15, color: P.metal });
      g.sphere(0.24, { x: 1.05, y: 2.55, color: P.shield, glow: 1 });
      g.sphere(0.24, { x: -1.05, y: 2.55, color: P.shield, glow: 1 });
      g.box(1.2, 0.1, 0.1, { y: 1.6, z: 0.68, color: S, glow: 0.8 });
      break;
    }
    case 'crawler': {
      for (let i = 0; i < 4; i++) {
        const z = 1.5 - i * 1.0;
        const w = 2.5 - Math.abs(i - 1.2) * 0.25;
        g.wedge(w, 1.15, 0.9, 0.95, { y: 0.3, z, color: i % 2 ? P.armor : 0x7c6250 });
        g.box(w + 0.2, 0.12, 0.2, { y: 0.55, z: z - 0.45, color: S, glow: 0.9 });
        g.box(w + 0.7, 0.18, 0.22, { y: 0.25, z, color: B });
      }
      g.box(1.3, 0.7, 0.8, { y: 0.6, z: 2.3, color: B });
      g.box(0.9, 0.15, 0.1, { y: 0.8, z: 2.72, color: S, glow: 1 });
      g.box(0.15, 0.15, 0.9, { x: 0.5, y: 0.45, z: 2.9, color: P.metal });
      g.box(0.15, 0.15, 0.9, { x: -0.5, y: 0.45, z: 2.9, color: P.metal });
      break;
    }
    case 'flitwing': {
      g.add(new THREE.ConeGeometry(0.42, 2.4, 6).rotateX(Math.PI / 2), { color: C2 });
      g.box(0.5, 0.35, 1.2, { y: 0.15, z: -0.6, color: B });
      g.box(0.3, 0.1, 0.5, { y: 0.35, z: 0.2, color: S, glow: 1 });
      g.box(0.15, 0.6, 0.6, { y: 0.35, z: -1.1, color: B });
      g.sphere(0.2, { z: -1.3, color: S, glow: 1.2 });
      break;
    }
    case 'gunship': {
      g.wedge(2.0, 1.3, 0.8, 4.2, { y: -0.6, color: C2 });
      g.box(1.2, 0.6, 1.4, { y: 0.5, z: 0.6, color: B });
      g.box(0.9, 0.12, 0.1, { y: 0.55, z: 1.32, color: S, glow: 1 });
      g.box(5.4, 0.22, 1.5, { y: 0.0, z: -0.4, color: B });
      for (const x of [-2.4, 2.4]) {
        g.tube(0.45, 1.8, 8, { x, y: -0.2, z: -1.4, color: P.metal });
        g.cyl(0.36, 0.36, 0.1, 8, { x, y: -0.2, z: -1.42, rx: Math.PI / 2, color: 0xff7a3a, glow: 1.5 });
      }
      g.tube(0.14, 1.4, 6, { x: 0.4, y: -0.55, z: 1.6, color: P.dark });
      g.tube(0.14, 1.4, 6, { x: -0.4, y: -0.55, z: 1.6, color: P.dark });
      break;
    }
    case 'walker': {
      // body only (legs are a separate instanced mesh)
      g.box(2.8, 1.6, 2.4, { y: 4.6, color: C2 });
      g.wedge(2.4, 0.9, 0.5, 1.2, { y: 5.4, z: 0.7, color: B });
      g.box(1.4, 0.2, 0.12, { y: 4.9, z: 1.26, color: S, glow: 1 });
      g.box(3.6, 0.5, 1.0, { y: 5.0, z: -0.4, color: B });
      for (const x of [-1.55, 1.55]) {
        g.box(0.7, 0.7, 2.2, { x, y: 4.2, z: 0.5, color: P.metal });
        g.tube(0.18, 1.2, 6, { x, y: 4.2, z: 1.6, color: P.dark });
        g.box(0.4, 0.4, 0.1, { x, y: 4.2, z: 2.8, color: S, glow: 1 });
      }
      g.box(1.6, 0.6, 1.0, { y: 5.7, z: -0.8, color: P.armor });
      g.box(0.9, 0.9, 0.9, { y: 3.6, color: B });
      break;
    }
    case 'leviathan': {
      // head with a three-part radial maw, facing +Z
      g.cyl(2.6, 3.1, 3.2, 10, { rx: Math.PI / 2, color: P.chitin });
      g.cyl(3.15, 3.15, 0.5, 10, { z: -1.0, rx: Math.PI / 2, color: P.armor });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
        const mx = Math.cos(a) * 1.7;
        const my = Math.sin(a) * 1.7;
        const jaw = new THREE.ConeGeometry(1.3, 3.2, 4);
        jaw.rotateX(Math.PI / 2);
        jaw.rotateZ(a);
        g.add(jaw, { x: mx, y: my, z: 2.6, color: 0x5a4030 });
        g.box(0.2, 0.2, 2.2, { x: Math.cos(a) * 1.0, y: Math.sin(a) * 1.0, z: 2.0, color: S, glow: 1.2 });
      }
      g.cyl(1.2, 1.5, 0.6, 8, { z: 1.7, rx: Math.PI / 2, color: S, glow: 1.6 });
      break;
    }
  }
  return g.build();
}

/** Walker leg: origin at hip, extends down to y = -4. */
export function walkerLegGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.box(0.7, 2.2, 0.8, { y: -1.1, color: P.chitin });
  g.box(0.55, 2.0, 0.6, { y: -3.0, z: 0.3, rx: -0.2, color: P.body });
  g.box(1.1, 0.3, 1.5, { y: -4.0, z: 0.35, color: P.metal });
  g.box(0.3, 0.3, 0.3, { y: -0.6, z: 0.45, color: P.seam, glow: 1 });
  return g.build();
}

/** Flitwing wing: origin at root, spans +X. */
export function wingGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.box(3.0, 0.08, 1.1, { x: 1.5, z: -0.1, color: P.bodyHi });
  g.box(2.4, 0.1, 0.14, { x: 1.4, y: 0.03, z: 0.35, color: P.seam, glow: 0.9 });
  return g.build();
}

export function leviathanSegmentGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(2.2, 2.2, 1.9, 10, { rx: Math.PI / 2, color: P.chitin });
  g.cyl(2.5, 2.5, 0.35, 10, { z: 0.7, rx: Math.PI / 2, color: P.armor });
  g.box(0.5, 0.9, 1.5, { y: 2.3, color: 0x5a4030 });
  g.cyl(2.25, 2.25, 0.12, 10, { z: -0.9, rx: Math.PI / 2, color: P.seam, glow: 0.8 });
  return g.build();
}

/** Tint multipliers per enemy type (instance colour). Mostly white: albedo comes from vertex colours. */
export const ENEMY_TINT: Record<EnemyType, number> = {
  scuttler: 0xffd8c8, raider: 0xffffff, shieldbearer: 0xd8e4ff, crawler: 0xffffff,
  flitwing: 0xffe0f0, gunship: 0xe0e8ff, walker: 0xffffff, leviathan: 0xffffff,
};

/** Visual scale per type (readability at gameplay zoom). */
export const ENEMY_SCALE: Record<EnemyType, number> = {
  scuttler: 1.1, raider: 1.15, shieldbearer: 1.15, crawler: 1.15, flitwing: 1.2, gunship: 1.1, walker: 1.2, leviathan: 1.15,
};

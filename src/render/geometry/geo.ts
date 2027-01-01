// Geometry builder + shared geometry palette (split out of builders.ts in P3-0 so per-entity model files under
// render/models/ import it without a cycle). Every geometry carries `color` (albedo), `glow` (emissive mask 0..1) and
// `recoil` (0/1) attributes, consumed by render/materials.ts. Forward = +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Branch } from '../../sim/types';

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

/** Branch accents (level 4 heads). */
export const BRANCH_ACCENT: Record<Branch, number> = { A: 0xff6a1f, B: 0xc07bff };

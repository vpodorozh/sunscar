// Placeholder-but-readable procedural geometry for turrets and enemies. Forward = +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EnemyType, TurretType } from '../../sim/types';

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, seg: number, x = 0, y = 0, z = 0, rx = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const p of clean) { p.deleteAttribute('uv'); }
  const g = mergeGeometries(clean, false);
  if (!g) throw new Error('merge failed');
  g.computeVertexNormals();
  return g;
}

/** Enemy body geometry, origin at ground contact (or body centre for flyers). */
export function enemyGeometry(type: EnemyType): THREE.BufferGeometry {
  switch (type) {
    case 'scuttler':
      return merge([box(0.9, 0.45, 1.1, 0, 0.35, 0), box(1.3, 0.12, 0.2, 0, 0.2, 0.25), box(1.3, 0.12, 0.2, 0, 0.2, -0.25)]);
    case 'raider':
      return merge([box(1.1, 1.2, 1.0, 0, 0.9, 0), box(0.7, 0.5, 0.7, 0, 1.75, 0.15), box(0.3, 0.3, 0.6, 0, 1.0, 0.7)]);
    case 'shieldbearer':
      return merge([box(1.2, 1.4, 1.1, 0, 1.0, 0), box(1.6, 1.8, 0.25, 0, 1.1, 0.7), box(0.6, 0.5, 0.6, 0, 1.95, 0)]);
    case 'crawler':
      return merge([box(2.0, 0.9, 1.0, 0, 0.6, 1.1), box(2.2, 1.0, 1.1, 0, 0.6, 0), box(2.0, 0.9, 1.0, 0, 0.6, -1.1), box(1.2, 0.6, 0.6, 0, 0.6, 1.9)]);
    case 'flitwing':
      return merge([cyl(0, 0.45, 1.8, 6, 0, 0, 0, Math.PI / 2), box(3.2, 0.08, 0.9, 0, 0.05, -0.1), box(1.2, 0.08, 0.5, 0, 0.05, -0.8)]);
    case 'gunship':
      return merge([box(1.6, 1.0, 3.4, 0, 0, 0), box(4.2, 0.2, 1.2, 0, 0.1, -0.3), cyl(0.35, 0.35, 1.2, 8, 1.3, -0.3, 0.6, Math.PI / 2), cyl(0.35, 0.35, 1.2, 8, -1.3, -0.3, 0.6, Math.PI / 2)]);
    case 'walker':
      return merge([box(2.2, 1.6, 2.0, 0, 4.3, 0), box(0.5, 3.6, 0.5, 0.7, 1.8, 0), box(0.5, 3.6, 0.5, -0.7, 1.8, 0), box(1.2, 0.6, 1.0, 0, 4.9, 1.1), box(0.3, 0.3, 1.4, 0.9, 4.0, 1.2)]);
    case 'leviathan':
      return merge([cyl(2.4, 3.0, 3.2, 10, 0, 0, 0, Math.PI / 2), box(1.4, 0.6, 1.8, 0, 1.6, 1.6, 0.4), box(1.4, 0.6, 1.8, 1.4, -0.8, 1.6, -0.2, 0.5), box(1.4, 0.6, 1.8, -1.4, -0.8, 1.6, -0.2, -0.5)]);
  }
}

export function leviathanSegmentGeometry(): THREE.BufferGeometry {
  return merge([cyl(2.1, 2.1, 1.8, 10, 0, 0, 0, Math.PI / 2), cyl(2.35, 2.35, 0.35, 10, 0, 0, 0.6, Math.PI / 2)]);
}

export const ENEMY_TINT: Record<EnemyType, number> = {
  scuttler: 0xb0403a, raider: 0x7a2f44, shieldbearer: 0x3f5a9a, crawler: 0x8a6a3a,
  flitwing: 0xa03c8c, gunship: 0x56667a, walker: 0x4a2a38, leviathan: 0x7a5236,
};

export const FLYER_ALTITUDE: Partial<Record<EnemyType, number>> = { flitwing: 6, gunship: 8 };

export interface TurretParts {
  base: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  accent: THREE.BufferGeometry;
  headY: number;
  yaw: boolean; // whether the head tracks targets
}

export function turretParts(type: TurretType): TurretParts {
  const base = merge([cyl(1.5, 1.8, 1.0, 8, 0, 0.5, 0)]);
  switch (type) {
    case 'pulse':
      return {
        base, headY: 1.6, yaw: true,
        head: merge([box(1.6, 0.9, 1.6, 0, 0, 0)]),
        accent: merge([cyl(0.17, 0.17, 2.4, 8, 0.35, 0.1, 1.5, Math.PI / 2), cyl(0.17, 0.17, 2.4, 8, -0.35, 0.1, 1.5, Math.PI / 2)]),
      };
    case 'mortar':
      return {
        base, headY: 1.4, yaw: true,
        head: merge([box(2.0, 0.8, 2.0, 0, 0, 0)]),
        accent: merge([cyl(0.7, 0.8, 1.8, 10, 0, 0.9, 0.3, -0.7)]),
      };
    case 'arc':
      return {
        base, headY: 1.0, yaw: false,
        head: merge([cyl(0.35, 0.5, 3.6, 8, 0, 1.8, 0)]),
        accent: merge([
          new THREE.TorusGeometry(0.9, 0.12, 6, 12).rotateX(Math.PI / 2).translate(0, 1.2, 0),
          new THREE.TorusGeometry(0.75, 0.12, 6, 12).rotateX(Math.PI / 2).translate(0, 2.2, 0),
          new THREE.TorusGeometry(0.6, 0.12, 6, 12).rotateX(Math.PI / 2).translate(0, 3.1, 0),
          new THREE.SphereGeometry(0.5, 10, 8).translate(0, 3.9, 0),
        ]),
      };
    case 'lance':
      return {
        base, headY: 1.7, yaw: true,
        head: merge([box(1.4, 1.0, 1.8, 0, 0, -0.2)]),
        accent: merge([box(0.18, 0.35, 4.6, 0.35, 0.2, 2.2), box(0.18, 0.35, 4.6, -0.35, 0.2, 2.2), box(0.25, 0.25, 0.6, 0, 0.2, 0.5)]),
      };
    case 'flak':
      return {
        base, headY: 1.6, yaw: true,
        head: merge([box(1.9, 1.1, 1.7, 0, 0, 0)]),
        accent: merge([
          cyl(0.15, 0.15, 1.6, 6, 0.45, 0.55, 1.0, Math.PI / 2 - 0.4), cyl(0.15, 0.15, 1.6, 6, -0.45, 0.55, 1.0, Math.PI / 2 - 0.4),
          cyl(0.15, 0.15, 1.6, 6, 0.45, 0.1, 1.1, Math.PI / 2 - 0.4), cyl(0.15, 0.15, 1.6, 6, -0.45, 0.1, 1.1, Math.PI / 2 - 0.4),
        ]),
      };
    case 'stasis':
      return {
        base, headY: 2.6, yaw: false,
        head: merge([new THREE.SphereGeometry(0.55, 12, 10)]),
        accent: merge([new THREE.TorusGeometry(1.2, 0.14, 6, 20).rotateX(Math.PI / 2)]),
      };
  }
}

export const TURRET_ACCENT: Record<TurretType, number> = {
  pulse: 0xffc46b, mortar: 0xff8a1f, arc: 0x7df3ff, lance: 0xfff1c9, flak: 0xffe14a, stasis: 0x3ad1ff,
};
export const BRANCH_ACCENT = { A: 0xff5a1f, B: 0xb46bff };

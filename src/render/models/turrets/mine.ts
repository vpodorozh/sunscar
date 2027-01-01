// Mine Layer render model (PHASE3 §P3-B). A squat non-yaw launcher: an armoured drum carrying racks of disc mines
// around a stubby upward lob tube (the muzzle), slowly turning while it waits. Levels add racked mines and armour.
// Cluster Field (A): a crowded carousel of small mines and three short tubes. Tremor Charge (B): one heavy charge on
// a seismic spike driven into the pad, braced by pistons.
import * as THREE from 'three';
import type { Branch } from '../../../sim/types';
import type { TurretParts } from '../../geometry/builders';
import { BRANCH_ACCENT, Geo, P } from '../../geometry/geo';
import type { TurretModel } from '../types';

const ACCENT = 0xb8ff5a;

function disc(g: Geo, x: number, y: number, z: number, r: number, acc: number): void {
  g.cyl(r, r * 1.08, r * 0.55, 8, { x, y, z, color: P.dark });
  g.cyl(r * 0.45, r * 0.45, r * 0.2, 6, { x, y: y + r * 0.35, z, color: acc, glow: 1.2 });
}

export const MINE_MODEL: TurretModel = {
  accent: ACCENT,
  idleSpin: 0.35,
  parts(level: number, branch: Branch | null): TurretParts {
    const acc = branch ? BRANCH_ACCENT[branch] : ACCENT;
    const L = Math.min(level, 3);
    const g = new Geo();
    const muzzles: THREE.Vector3[] = [];
    // drum
    g.cyl(1.55, 1.7, 0.9, 8, { y: 0, ry: Math.PI / 8, color: P.metal });
    g.cyl(1.25, 1.55, 0.3, 8, { y: 0.6, ry: Math.PI / 8, color: P.plate });
    // level pips around the rim
    for (let i = 0; i < Math.min(level, 4); i++) {
      const a = Math.PI + (i - (Math.min(level, 4) - 1) / 2) * 0.32;
      g.box(0.22, 0.14, 0.22, { x: Math.cos(a) * 1.62, y: 0.2, z: Math.sin(a) * 1.62, color: acc, glow: 1 });
    }
    if (branch === 'A') {
      // carousel of small mines, two tiers
      for (let tier = 0; tier < 2; tier++) {
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + tier * 0.35;
          const r = tier ? 0.75 : 1.2;
          disc(g, Math.cos(a) * r, 0.85 + tier * 0.35, Math.sin(a) * r, 0.24, acc);
        }
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const x = Math.cos(a) * 0.3;
        const z = Math.sin(a) * 0.3;
        g.cyl(0.2, 0.24, 1.3, 7, { x, y: 1.5, z, color: P.dark });
        g.cyl(0.24, 0.24, 0.12, 7, { x, y: 2.15, z, color: acc, glow: 1 });
      }
      muzzles.push(new THREE.Vector3(0, 2.2, 0));
    } else if (branch === 'B') {
      // seismic spike through the drum, one heavy charge, bracing pistons
      g.add(new THREE.ConeGeometry(0.45, 1.6, 6).rotateX(Math.PI), { y: -0.6, color: P.steel });
      g.cyl(0.32, 0.32, 2.2, 6, { y: 1.5, color: P.steel });
      g.cyl(0.95, 0.95, 0.7, 10, { y: 1.35, color: P.dark });
      g.torus(0.98, 0.1, { y: 1.55, color: acc, glow: 1.3 }, 14);
      g.torus(0.98, 0.1, { y: 1.15, color: acc, glow: 1.3 }, 14);
      g.sphere(0.35, { y: 2.7, color: acc, glow: 1.5 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        g.box(0.18, 1.6, 0.18, { x: Math.cos(a) * 1.1, y: 1.0, z: Math.sin(a) * 1.1, rz: Math.cos(a) * 0.35, rx: -Math.sin(a) * 0.35, color: P.brass });
      }
      muzzles.push(new THREE.Vector3(0, 2.8, 0));
    } else {
      const n = 2 + L;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        disc(g, Math.cos(a) * 1.05, 0.9, Math.sin(a) * 1.05, 0.34, acc);
      }
      g.cyl(0.34, 0.42, 1.2 + L * 0.15, 8, { y: 1.3, color: P.dark });
      g.cyl(0.42, 0.42, 0.14, 8, { y: 1.95 + L * 0.08, color: acc, glow: 1 });
      if (L >= 2) for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        g.box(0.5, 0.6, 0.18, { x: Math.cos(a) * 1.6, y: 0.2, z: Math.sin(a) * 1.6, ry: -a, color: P.plate });
      }
      muzzles.push(new THREE.Vector3(0, 2.0 + L * 0.1, 0));
    }
    return { head: g.build(), headY: 1.0, yaw: false, muzzles, recoil: 0, glowColor: acc, height: 2.4 };
  },
};

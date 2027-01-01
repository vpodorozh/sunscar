// Rail Driver render model (PHASE3 §P3-B). Coilgun silhouette, distinct from the Sun Lance's open rails: a hexagonal
// breech, a square barrel shroud threaded with glowing capacitor coils, and a bank of upright capacitor cells at the
// back. Levels add coils, cells and barrel length. Skewer (A): a long spear barrel with a split tri-rail tip and an
// armoured breech. Shockline (B): short heavy barrel with heat-sink fins and a venting plasma manifold.
import * as THREE from 'three';
import type { Branch } from '../../../sim/types';
import type { TurretParts } from '../../geometry/builders';
import { BRANCH_ACCENT, Geo, P } from '../../geometry/geo';
import type { TurretModel } from '../types';

const ACCENT = 0xff5a7a;

function pips(g: Geo, level: number, y: number, z: number, color: number): void {
  const n = Math.min(level, 4);
  for (let i = 0; i < n; i++) g.box(0.26, 0.14, 0.12, { x: (i - (n - 1) / 2) * 0.4, y, z, color, glow: 1 });
}

function coil(g: Geo, z: number, r: number, color: number, glow: number): void {
  const t = new THREE.TorusGeometry(r, 0.11, 4, 10);
  g.add(t, { y: 0.35, z, color, glow, recoil: 1 });
}

export const RAIL_MODEL: TurretModel = {
  accent: ACCENT,
  parts(level: number, branch: Branch | null): TurretParts {
    const acc = branch ? BRANCH_ACCENT[branch] : ACCENT;
    const L = Math.min(level, 3);
    const g = new Geo();
    // chassis: hex breech on a sloped cradle
    g.wedge(2.2, 1.0, 0.6, 2.6, { y: -0.6, z: -0.2, color: P.metal });
    g.cyl(0.95, 0.95, 1.5, 6, { y: 0.35, z: -0.4, rx: Math.PI / 2, color: P.dark });
    g.box(2.4, 0.22, 0.5, { y: -0.05, z: -1.45, color: P.plate });
    pips(g, level, 0.05, -1.75, acc);
    // capacitor bank behind the breech
    const cells = branch ? 4 : 1 + L;
    for (let i = 0; i < cells; i++) {
      const x = (i - (cells - 1) / 2) * 0.55;
      g.cyl(0.2, 0.2, 1.1, 6, { x, y: 0.75, z: -1.2, color: P.steel });
      g.cyl(0.14, 0.14, 0.2, 6, { x, y: 1.35, z: -1.2, color: acc, glow: 1.2 });
    }
    let len: number;
    if (branch === 'A') {
      // Skewer: long spear, three rails converging on a split tip
      len = 7.6;
      g.box(0.62, 0.62, len - 1.2, { y: 0.35, z: (len - 1.2) / 2 + 0.3, color: P.dark, recoil: 1 });
      for (const [x, y] of [[0, 0.78], [-0.4, 0.05], [0.4, 0.05]] as const) {
        g.box(0.14, 0.14, len, { x, y: y, z: len / 2 + 0.2, color: P.steel, recoil: 1 });
        g.box(0.06, 0.06, len * 0.9, { x: x * 0.8, y: y * 0.9 + 0.04, z: len / 2 + 0.35, color: acc, glow: 1.4, recoil: 1 });
      }
      for (let i = 0; i < 6; i++) coil(g, 1.0 + i * 0.95, 0.5, i % 2 ? P.brass : acc, i % 2 ? 0 : 1.1);
      g.add(new THREE.ConeGeometry(0.34, 0.9, 4).rotateX(Math.PI / 2), { y: 0.35, z: len + 0.55, color: acc, glow: 1.2, recoil: 1 });
      g.box(2.6, 1.0, 1.0, { y: 0.35, z: -0.3, color: P.brass });
    } else if (branch === 'B') {
      // Shockline: short heavy barrel, heat-sink fins, plasma manifold under the muzzle
      len = 5.2;
      g.box(0.9, 0.9, len - 0.8, { y: 0.35, z: (len - 0.8) / 2 + 0.3, color: P.dark, recoil: 1 });
      for (let i = 0; i < 7; i++) {
        g.box(1.7, 0.08, 0.16, { y: 0.35, z: 0.9 + i * 0.55, color: P.steel, recoil: 1 });
        g.box(0.08, 1.5, 0.16, { y: 0.35, z: 0.9 + i * 0.55, color: P.steel, recoil: 1 });
      }
      g.box(0.5, 0.3, len - 1.2, { y: -0.2, z: (len - 1.2) / 2 + 0.8, color: acc, glow: 1.1, recoil: 1 });
      for (const x of [-0.32, 0.32]) g.box(0.1, 0.1, len, { x, y: 0.82, z: len / 2 + 0.2, color: acc, glow: 1.3, recoil: 1 });
      g.box(1.2, 1.2, 0.5, { y: 0.35, z: len, color: P.metal, recoil: 1 });
    } else {
      len = 4.8 + L * 0.5;
      g.box(0.7, 0.7, len - 0.6, { y: 0.35, z: (len - 0.6) / 2 + 0.3, color: P.dark, recoil: 1 });
      for (const x of [-0.24, 0.24]) g.box(0.07, 0.07, len - 0.4, { x, y: 0.74, z: len / 2 + 0.2, color: acc, glow: 1.2, recoil: 1 });
      const coils = 2 + L;
      for (let i = 0; i < coils; i++) coil(g, 1.0 + i * ((len - 1.6) / coils), 0.48, i === coils - 1 ? acc : P.brass, i === coils - 1 ? 1 : 0.15);
      g.box(0.95, 0.95, 0.4, { y: 0.35, z: len, color: P.metal, recoil: 1 });
      if (L >= 3) for (const x of [-1.1, 1.1]) g.box(0.35, 0.8, 1.6, { x, y: 0.2, z: -0.2, color: P.plate });
    }
    return {
      head: g.build(), headY: 1.6, yaw: true, muzzles: [new THREE.Vector3(0, 0.35, len + 0.4)],
      recoil: branch === 'A' ? 0.9 : 0.7, glowColor: acc, height: 2.6,
    };
  },
};

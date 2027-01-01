// One Group per turret, synced from sim state each frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameState, Turret, TurretType } from '../sim/types';
import { BRANCH_ACCENT, TURRET_ACCENT, turretParts, type TurretParts } from './geometry/builders';
import { C } from './palette';

interface View {
  group: THREE.Group;
  head: THREE.Group;
  accentMat: THREE.MeshStandardMaterial;
  pips: THREE.Mesh;
  stunRing: THREE.Mesh;
  level: number;
  branch: string | null;
  yaw: number;
  recoil: number;
}

export class TurretViews {
  private views = new Map<number, View>();
  private parts = new Map<TurretType, TurretParts>();
  private baseMat = new THREE.MeshStandardMaterial({ color: C.metal, roughness: 0.55, metalness: 0.6 });
  private headMat = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.6, metalness: 0.3 });
  private pipGeos: THREE.BufferGeometry[] = [1, 2, 3, 4].map((n) =>
    mergeGeometries(Array.from({ length: n }, (_, i) => {
      const a = Math.PI * 0.75 + i * 0.35;
      return new THREE.BoxGeometry(0.35, 0.2, 0.35).translate(Math.cos(a) * 1.55, 0.9, Math.sin(a) * 1.55);
    }), false)!,
  );
  private pipMat = new THREE.MeshBasicMaterial({ color: C.soliteOrange });
  private stunGeo = new THREE.TorusGeometry(1.0, 0.1, 4, 16).rotateX(Math.PI / 2);
  private stunMat = new THREE.MeshBasicMaterial({ color: 0x9ad8ff });

  constructor(private readonly scene: THREE.Scene) {}

  private getParts(type: TurretType): TurretParts {
    let p = this.parts.get(type);
    if (!p) { p = turretParts(type); this.parts.set(type, p); }
    return p;
  }

  private create(t: Turret): View {
    const parts = this.getParts(t.type);
    const group = new THREE.Group();
    group.position.set(t.x, 0.35, t.z);
    const base = new THREE.Mesh(parts.base, this.baseMat);
    base.castShadow = true;
    group.add(base);
    const head = new THREE.Group();
    head.position.y = parts.headY;
    const headMesh = new THREE.Mesh(parts.head, this.headMat);
    headMesh.castShadow = true;
    const accentMat = new THREE.MeshStandardMaterial({
      color: TURRET_ACCENT[t.type], emissive: TURRET_ACCENT[t.type], emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.5,
    });
    const accent = new THREE.Mesh(parts.accent, accentMat);
    accent.castShadow = true;
    head.add(headMesh, accent);
    group.add(head);
    const pips = new THREE.Mesh(this.pipGeos[0], this.pipMat);
    group.add(pips);
    const stunRing = new THREE.Mesh(this.stunGeo, this.stunMat);
    stunRing.position.y = 4.5;
    group.add(stunRing);
    this.scene.add(group);
    return { group, head, accentMat, pips, stunRing, level: 0, branch: null, yaw: t.aim, recoil: 0 };
  }

  /** Called on fire events for a small recoil kick. */
  kick(turretId: number): void {
    const v = this.views.get(turretId);
    if (v) v.recoil = 1;
  }

  sync(s: GameState, dt: number, time: number): void {
    const seen = new Set<number>();
    for (const t of s.turrets) {
      seen.add(t.id);
      let v = this.views.get(t.id);
      if (!v) { v = this.create(t); this.views.set(t.id, v); }
      const parts = this.getParts(t.type);
      if (v.level !== t.level || v.branch !== t.branch) {
        v.level = t.level;
        v.branch = t.branch;
        const sc = 1 + 0.1 * (t.level - 1);
        v.head.scale.setScalar(sc);
        v.pips.geometry = this.pipGeos[t.level - 1]!;
        const col = t.branch ? BRANCH_ACCENT[t.branch] : TURRET_ACCENT[t.type];
        v.accentMat.color.setHex(col);
        v.accentMat.emissive.setHex(col);
        v.accentMat.emissiveIntensity = t.branch ? 0.8 : 0.35 + 0.1 * t.level;
      }
      if (parts.yaw) {
        let d = t.aim - v.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        v.yaw += d * Math.min(1, dt * 18);
        v.head.rotation.y = v.yaw;
      } else if (t.type === 'stasis') {
        v.head.rotation.y = time * 0.8;
        v.head.position.y = parts.headY + Math.sin(time * 2 + t.id) * 0.2;
      }
      v.recoil = Math.max(0, v.recoil - dt * 8);
      v.head.position.y = (t.type === 'stasis' ? v.head.position.y : parts.headY) - v.recoil * 0.12;
      const stunned = t.stunT > 0;
      v.stunRing.visible = stunned;
      if (stunned) v.stunRing.rotation.y = time * 6;
      v.head.rotation.x = stunned ? 0.25 : 0;
      v.accentMat.emissiveIntensity = stunned ? 0.05 : t.branch ? 0.8 : 0.35 + 0.1 * t.level;
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.scene.remove(v.group);
        v.accentMat.dispose();
        this.views.delete(id);
      }
    }
  }

  clear(): void {
    for (const v of this.views.values()) { this.scene.remove(v.group); v.accentMat.dispose(); }
    this.views.clear();
  }
}

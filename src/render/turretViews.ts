// Turrets: shared instanced plinths + one head mesh per turret (geometry per type/level/branch, cached).
// Juice: recoil (shader), body squash, build drop, upgrade sweep, sell collapse, stun dim/droop, overcharge tint.
import * as THREE from 'three';
import type { Branch, GameState, Turret, TurretType } from '../sim/types';
import { turretBaseGeometry, turretParts, type TurretParts } from './geometry/builders';
import { glowMaterial, type GlowMaterial } from './materials';
import { TURRET_MODELS } from './models/turrets';
import type { TurretModel } from './models/types';

const modelOf = (type: TurretType): TurretModel | undefined => (TURRET_MODELS as Partial<Record<TurretType, TurretModel>>)[type];

interface View {
  id: number;
  type: TurretType;
  group: THREE.Group;
  head: THREE.Mesh;
  mat: GlowMaterial;
  parts: TurretParts;
  key: string;
  yaw: number;
  recoil: number; // 0..1 phase timer
  recoilDur: number;
  squash: number;
  drop: number; // build drop timer (s)
  sweep: number; // upgrade sweep timer
  dying: number; // sell collapse timer (>0 while collapsing)
  muzzleIdx: number;
  x: number; z: number;
  spin: number;
}

const DROP_T = 0.32;
const SWEEP_T = 0.5;
const DIE_T = 0.3;

function easeOutBack(k: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}

export class TurretViews {
  private views = new Map<number, View>();
  private dying: View[] = [];
  private partsCache = new Map<string, TurretParts>();
  private bases: THREE.InstancedMesh;
  private ghost: THREE.Mesh;
  private ghostKey = '';
  private m = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  private ocTint = new THREE.Color(0x3ad1ff).multiplyScalar(0.9);
  /** called when a build-drop lands (for dust + thud) */
  onLand: ((x: number, z: number) => void) | null = null;

  constructor(private readonly scene: THREE.Scene) {
    const baseMat = glowMaterial({ roughness: 0.6, metalness: 0.5, gameplay: true });
    this.bases = new THREE.InstancedMesh(turretBaseGeometry(), baseMat, 32);
    this.bases.count = 0;
    this.bases.castShadow = true;
    this.bases.receiveShadow = true;
    this.bases.frustumCulled = false;
    scene.add(this.bases);
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
    this.ghost.visible = false;
    this.ghost.renderOrder = 25;
    scene.add(this.ghost);
  }

  parts(type: TurretType, level: number, branch: Branch | null): TurretParts {
    const key = `${type}|${level}|${branch ?? ''}`;
    let p = this.partsCache.get(key);
    if (!p) { p = turretParts(type, level, branch); this.partsCache.set(key, p); }
    return p;
  }

  private create(t: Turret): View {
    const parts = this.parts(t.type, t.level, t.branch);
    const group = new THREE.Group();
    group.position.set(t.x, 0, t.z);
    const mat = glowMaterial({ roughness: 0.55, metalness: 0.45, glowIntensity: 2.2, gameplay: true });
    const head = new THREE.Mesh(parts.head, mat);
    head.castShadow = true;
    head.position.y = parts.headY;
    group.add(head);
    this.scene.add(group);
    return {
      id: t.id, type: t.type, group, head, mat, parts, key: `${t.level}|${t.branch}`, yaw: t.aim, recoil: 0, recoilDur: 0.12,
      squash: 0, drop: DROP_T, sweep: 0, dying: 0, muzzleIdx: 0, x: t.x, z: t.z, spin: 0,
    };
  }

  /** Fire: recoil kick + squash. Returns the world-space muzzle for fx. */
  fire(turretId: number, out: THREE.Vector3): THREE.Vector3 | null {
    const v = this.views.get(turretId);
    if (!v) return null;
    v.recoil = 1;
    v.recoilDur = v.parts.recoil >= 0.5 ? 0.3 : 0.12;
    v.squash = 1;
    const mz = v.parts.muzzles[v.muzzleIdx % v.parts.muzzles.length]!;
    v.muzzleIdx++;
    v.head.updateWorldMatrix(true, false);
    return out.copy(mz).applyMatrix4(v.head.matrixWorld);
  }

  /** Muzzle position without firing (e.g. arc/stasis emitters). */
  muzzle(turretId: number, out: THREE.Vector3): THREE.Vector3 | null {
    const v = this.views.get(turretId);
    if (!v) return null;
    v.head.updateWorldMatrix(true, false);
    return out.copy(v.parts.muzzles[0]!).applyMatrix4(v.head.matrixWorld);
  }

  yawOf(turretId: number): number { return this.views.get(turretId)?.yaw ?? 0; }
  heightOf(turretId: number): number { const v = this.views.get(turretId); return v ? v.parts.headY + v.parts.height * 0.5 : 2; }

  upgraded(turretId: number): void {
    const v = this.views.get(turretId);
    if (v) v.sweep = SWEEP_T;
  }

  setGhost(type: TurretType | null, x = 0, z = 0, time = 0): void {
    if (!type) { this.ghost.visible = false; return; }
    if (this.ghostKey !== type) {
      this.ghostKey = type;
      this.ghost.geometry = this.parts(type, 1, null).head;
    }
    const p = this.parts(type, 1, null);
    this.ghost.visible = true;
    this.ghost.position.set(x, p.headY + 0.4 + Math.sin(time * 4) * 0.15, z);
    this.ghost.rotation.y = -Math.PI / 2;
  }

  sync(s: GameState, dt: number, time: number, overcharge: boolean): void {
    const seen = new Set<number>();
    let bi = 0;
    for (const t of s.turrets) {
      seen.add(t.id);
      let v = this.views.get(t.id);
      if (!v) { v = this.create(t); this.views.set(t.id, v); }
      const key = `${t.level}|${t.branch}`;
      if (v.key !== key) {
        v.key = key;
        v.parts = this.parts(t.type, t.level, t.branch);
        v.head.geometry = v.parts.head;
        v.head.position.y = v.parts.headY;
      }
      const p = v.parts;
      const u = v.mat.userData.u;
      // aim
      if (p.yaw) {
        let d = t.aim - v.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        v.yaw += d * Math.min(1, dt * 16);
        v.head.rotation.y = v.yaw;
      } else if (t.type === 'stasis') {
        v.spin += dt * (t.stunT > 0 ? 0.2 : 1.1);
        v.head.rotation.y = v.spin;
      } else if (modelOf(t.type)?.idleSpin) {
        v.spin += dt * (t.stunT > 0 ? 0.2 : modelOf(t.type)!.idleSpin!);
        v.head.rotation.y = v.spin;
      }
      // recoil (easeOutBack return)
      if (v.recoil > 0) v.recoil = Math.max(0, v.recoil - dt / v.recoilDur);
      const rk = v.recoil > 0 ? 1 - easeOutBack(1 - v.recoil) : 0;
      u.uRecoil.value = p.recoil * Math.max(-0.2, rk);
      if (v.squash > 0) v.squash = Math.max(0, v.squash - dt / 0.12);
      const sq = v.squash * 0.06;
      // build drop
      let yOff = 0;
      if (v.drop > 0) {
        v.drop = Math.max(0, v.drop - dt);
        const k = 1 - v.drop / DROP_T;
        yOff = 6 * (1 - k * k);
        if (v.drop === 0) { v.squash = 2.5; this.onLand?.(t.x, t.z); }
      }
      const float = t.type === 'stasis' || modelOf(t.type)?.float ? Math.sin(time * 2 + t.id) * 0.25 : 0;
      v.head.position.y = p.headY + yOff + float - (t.stunT > 0 ? 0.15 : 0);
      v.head.scale.set(1 + sq, 1 - sq, 1 + sq);
      v.head.rotation.x = t.stunT > 0 ? 0.22 + Math.sin(time * 30) * 0.03 : 0;
      // upgrade sweep
      if (v.sweep > 0) {
        v.sweep = Math.max(0, v.sweep - dt);
        const k = 1 - v.sweep / SWEEP_T;
        u.uSweep.value = -1 + k * (p.height + 2);
        u.uFlash.value = (1 - k) * 0.6;
      } else { u.uSweep.value = -100; u.uFlash.value = 0; }
      // stun dims, overcharge tints
      u.uDim.value = t.stunT > 0 ? 0.12 + 0.2 * Math.max(0, Math.sin(time * 23)) : 1;
      if (overcharge && t.type !== 'stasis' && !modelOf(t.type)?.noOverchargeTint && t.stunT <= 0) u.uTint.value.copy(this.ocTint).multiplyScalar(0.8 + 0.2 * Math.sin(time * 12 + t.id));
      else u.uTint.value.setRGB(0, 0, 0);
      // plinth
      this.m.makeTranslation(t.x, 0.3, t.z);
      this.bases.setMatrixAt(bi++, this.m);
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) { this.views.delete(id); v.dying = DIE_T; this.dying.push(v); }
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const v = this.dying[i]!;
      v.dying -= dt;
      if (v.dying <= 0) {
        this.scene.remove(v.group);
        v.mat.dispose();
        this.dying.splice(i, 1);
        continue;
      }
      const k = v.dying / DIE_T;
      v.head.scale.set(1 + (1 - k) * 0.3, k, 1 + (1 - k) * 0.3);
      v.head.position.y = v.parts.headY * k;
      v.mat.userData.u.uFlash.value = (1 - k) * 1.5;
    }
    this.bases.count = bi;
    this.bases.instanceMatrix.needsUpdate = true;
  }

  worldPos(turretId: number, out: THREE.Vector3): THREE.Vector3 | null {
    const v = this.views.get(turretId);
    if (!v) return null;
    return out.set(v.x, v.parts.headY + 1, v.z);
  }

  clear(): void {
    for (const v of [...this.views.values(), ...this.dying]) { this.scene.remove(v.group); v.mat.dispose(); }
    this.views.clear();
    this.dying.length = 0;
    this.tmp.set(0, 0, 0);
  }
}

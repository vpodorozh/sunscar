// Enemies: one InstancedMesh per type, plus leviathan segments, shield shells, HP bars.
import * as THREE from 'three';
import { ENEMY_CAP } from '../sim/constants';
import { BOSS, ENEMIES, ENEMY_TYPES } from '../sim/data/enemies';
import { LANES } from '../sim/data/map';
import { directionAt, normalAt, pointAt } from '../sim/path';
import type { EnemyType, GameState, Vec2 } from '../sim/types';
import { ENEMY_TINT, FLYER_ALTITUDE, enemyGeometry, leviathanSegmentGeometry } from './geometry/builders';
import { C } from './palette';

const MAX_BOSSES = 8;

export class EnemyViews {
  private meshes = new Map<EnemyType, THREE.InstancedMesh>();
  private segments: THREE.InstancedMesh;
  private ripples: THREE.InstancedMesh;
  private shields: THREE.InstancedMesh;
  private bars: THREE.InstancedMesh;
  private flash = new Map<number, number>();
  /** Last rendered world position per enemy id (used by fx for chain targets). */
  readonly lastPos = new Map<number, THREE.Vector3>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private col = new THREE.Color();
  private white = new THREE.Color(1, 1, 1);
  private tmp: Vec2 = { x: 0, z: 0 };
  private tmpN: Vec2 = { x: 0, z: 0 };
  private tmpD: Vec2 = { x: 0, z: 0 };
  private roll = new THREE.Quaternion();
  private fwd = new THREE.Vector3(0, 0, 1);
  private stunCol = new THREE.Color(0x9ad8ff);

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35, emissive: C.enemyEmissive, emissiveIntensity: 0.08 });
    for (const type of ENEMY_TYPES) {
      const cap = type === 'leviathan' ? MAX_BOSSES : ENEMY_CAP;
      const mesh = new THREE.InstancedMesh(enemyGeometry(type), mat, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(ENEMY_TINT[type]));
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      scene.add(mesh);
      this.meshes.set(type, mesh);
    }
    this.segments = new THREE.InstancedMesh(leviathanSegmentGeometry(), mat, MAX_BOSSES * BOSS.segments);
    this.segments.setColorAt(0, new THREE.Color(ENEMY_TINT.leviathan));
    this.segments.count = 0;
    this.segments.frustumCulled = false;
    this.segments.castShadow = true;
    scene.add(this.segments);

    const rippleGeo = new THREE.CylinderGeometry(1, 1.4, 0.5, 14, 1, true);
    this.ripples = new THREE.InstancedMesh(rippleGeo, new THREE.MeshStandardMaterial({ color: 0xc08a58, roughness: 1, transparent: true, opacity: 0.85 }), MAX_BOSSES * (BOSS.segments + 1));
    this.ripples.count = 0;
    this.ripples.frustumCulled = false;
    scene.add(this.ripples);

    this.shields = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: C.shield, transparent: true, opacity: 0.28, depthWrite: false, wireframe: false }),
      ENEMY_CAP,
    );
    this.shields.count = 0;
    this.shields.frustumCulled = false;
    scene.add(this.shields);

    this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), ENEMY_CAP);
    this.bars.setColorAt(0, new THREE.Color(1, 1, 1));
    this.bars.count = 0;
    this.bars.frustumCulled = false;
    scene.add(this.bars);
  }

  onHit(id: number): void {
    this.flash.set(id, 0.08);
  }

  sync(s: GameState, dt: number, time: number, cameraYaw: number): void {
    const counts = new Map<EnemyType, number>();
    let shieldN = 0;
    let barN = 0;
    let segN = 0;
    let ripN = 0;
    const seen = new Set<number>();
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      seen.add(e.id);
      const def = ENEMIES[e.type];
      const mesh = this.meshes.get(e.type)!;
      const i = counts.get(e.type) ?? 0;
      counts.set(e.type, i + 1);
      const lane = LANES[e.lane];
      const dir = directionAt(lane, e.dist, this.tmp);
      const yaw = Math.atan2(dir.x, dir.z);
      let y = FLYER_ALTITUDE[e.type] ?? 0;
      if (def.flying) y += Math.sin(time * 3 + e.id) * 0.3;
      if (def.boss) y = e.burrowed ? -2.2 : 1.4;
      if (e.type === 'walker') y = Math.abs(Math.sin(time * 4 + e.id)) * 0.25;
      this.q.setFromAxisAngle(this.up, yaw);
      if (e.type === 'flitwing') {
        // wing flap as a roll wobble
        this.roll.setFromAxisAngle(this.fwd, Math.sin(time * 14 + e.id) * 0.35);
        this.q.multiply(this.roll);
      }
      this.p.set(e.x, y, e.z);
      this.sc.setScalar(1);
      this.m.compose(this.p, this.q, this.sc);
      mesh.setMatrixAt(i, this.m);
      let f = this.flash.get(e.id) ?? 0;
      if (f > 0) { f -= dt; this.flash.set(e.id, f); }
      this.col.setHex(ENEMY_TINT[e.type]);
      if (e.stunT > 0) this.col.lerp(this.stunCol, 0.5);
      if (f > 0) this.col.copy(this.white);
      mesh.setColorAt(i, this.col);

      let lp = this.lastPos.get(e.id);
      if (!lp) { lp = new THREE.Vector3(); this.lastPos.set(e.id, lp); }
      lp.set(e.x, def.flying ? y : def.boss ? 1.5 : 1, e.z);

      if (def.boss) {
        // trailing segments
        for (let k = 1; k <= BOSS.segments; k++) {
          const d = e.dist - k * BOSS.segmentSpacing;
          if (d < 0) break;
          pointAt(lane, d, this.tmp);
          normalAt(lane, d, this.tmpN);
          const dd = directionAt(lane, d, this.tmpD);
          const sy = e.burrowed ? -2.4 : 1.2 + Math.sin(time * 3 - k * 0.6) * 0.35;
          this.p.set(this.tmp.x, sy, this.tmp.z);
          this.q.setFromAxisAngle(this.up, Math.atan2(dd.x, dd.z));
          this.sc.setScalar(1 - k * 0.025);
          this.m.compose(this.p, this.q, this.sc);
          this.segments.setMatrixAt(segN, this.m);
          this.segments.setColorAt(segN++, this.col.setHex(ENEMY_TINT.leviathan).multiplyScalar(k % 2 ? 0.8 : 1));
          if (e.burrowed && k % 3 === 0) {
            this.p.set(this.tmp.x, 0.1, this.tmp.z);
            this.sc.set(1.6, 0.6 + 0.3 * Math.sin(time * 6 + k), 1.6);
            this.m.compose(this.p, this.q, this.sc);
            this.ripples.setMatrixAt(ripN++, this.m);
          }
        }
        if (e.burrowed) {
          this.p.set(e.x, 0.2, e.z);
          this.sc.set(2.6, 1 + 0.4 * Math.sin(time * 8), 2.6);
          this.m.compose(this.p, this.q.identity(), this.sc);
          this.ripples.setMatrixAt(ripN++, this.m);
        }
      }

      if (e.shield > 0) {
        const r = def.radius * 1.7;
        this.p.set(e.x, def.flying ? y : def.radius + 0.4, e.z);
        this.sc.setScalar(r * (0.75 + 0.25 * (e.shield / Math.max(1, e.maxShield))));
        this.m.compose(this.p, this.q.identity(), this.sc);
        this.shields.setMatrixAt(shieldN++, this.m);
      }

      if ((e.hp < e.maxHp || (e.maxShield > 0 && e.shield < e.maxShield)) && !e.burrowed) {
        const frac = Math.max(0, e.hp / e.maxHp);
        const w = Math.max(1.2, def.radius * 2) * frac;
        const top = def.flying ? y + 1.6 : def.boss ? 5 : e.type === 'walker' ? 6 : def.radius * 2 + 1.2;
        this.q.setFromAxisAngle(this.up, cameraYaw);
        this.p.set(e.x, top, e.z);
        this.sc.set(Math.max(0.05, w), 1, 1);
        this.m.compose(this.p, this.q, this.sc);
        this.bars.setMatrixAt(barN, this.m);
        this.col.setRGB(1 - frac, 0.35 + 0.65 * frac, 0.2);
        this.bars.setColorAt(barN, this.col);
        barN++;
      }
    }
    for (const [type, mesh] of this.meshes) {
      mesh.count = counts.get(type) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.segments.count = segN;
    this.segments.instanceMatrix.needsUpdate = true;
    if (this.segments.instanceColor) this.segments.instanceColor.needsUpdate = true;
    this.ripples.count = ripN;
    this.ripples.instanceMatrix.needsUpdate = true;
    this.shields.count = shieldN;
    this.shields.instanceMatrix.needsUpdate = true;
    this.bars.count = barN;
    this.bars.instanceMatrix.needsUpdate = true;
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;
    // prune caches a little after death so same-frame fx can still read positions
    if (this.lastPos.size > seen.size + 64) {
      for (const id of this.lastPos.keys()) if (!seen.has(id)) this.lastPos.delete(id);
      for (const id of this.flash.keys()) if (!seen.has(id)) this.flash.delete(id);
    }
  }

  clear(): void {
    this.lastPos.clear();
    this.flash.clear();
  }
}

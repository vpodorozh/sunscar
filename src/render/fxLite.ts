// Placeholder event visuals for M1/M2 (tracers, beams, arcs, explosions, pops, rings).
// M3 replaces this with the full juice layer in src/fx.
import * as THREE from 'three';
import { TURRETS } from '../sim/data/turrets';
import type { GameEvent, GameState } from '../sim/types';
import { FLYER_ALTITUDE } from './geometry/builders';
import { C } from './palette';

interface Beam { a: THREE.Vector3; b: THREE.Vector3; w: number; life: number; max: number; color: THREE.Color }
interface Ball { p: THREE.Vector3; r: number; life: number; max: number; color: THREE.Color; grow: number }
interface Ring { p: THREE.Vector3; r0: number; r1: number; life: number; max: number; color: THREE.Color }

const BEAM_CAP = 800;
const BALL_CAP = 256;
const RING_CAP = 64;

function additive(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
}

export class FxLite {
  private beams: Beam[] = [];
  private balls: Ball[] = [];
  private rings: Ring[] = [];
  private beamMesh: THREE.InstancedMesh;
  private ballMesh: THREE.InstancedMesh;
  private ringMesh: THREE.InstancedMesh;
  private telegraph: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private zAxis = new THREE.Vector3(0, 0, 1);
  /** Particle-ish count for perf(). */
  get active(): number { return this.beams.length + this.balls.length + this.rings.length; }

  constructor(scene: THREE.Scene, private readonly positions: Map<number, THREE.Vector3>) {
    const beamGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    this.beamMesh = new THREE.InstancedMesh(beamGeo, additive(), BEAM_CAP);
    this.ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), additive(), BALL_CAP);
    this.ringMesh = new THREE.InstancedMesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), additive(), RING_CAP);
    for (const mesh of [this.beamMesh, this.ballMesh, this.ringMesh]) {
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    this.telegraph = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), additive());
    (this.telegraph.material as THREE.MeshBasicMaterial).color.setHex(0xaee8ff);
    this.telegraph.visible = false;
    scene.add(this.telegraph);
  }

  private beam(a: THREE.Vector3, b: THREE.Vector3, w: number, life: number, color: number, intensity = 1): void {
    if (this.beams.length >= BEAM_CAP) this.beams.shift();
    this.beams.push({ a: a.clone(), b: b.clone(), w, life, max: life, color: new THREE.Color(color).multiplyScalar(intensity) });
  }

  private ball(x: number, y: number, z: number, r: number, life: number, color: number, grow = 1): void {
    if (this.balls.length >= BALL_CAP) this.balls.shift();
    this.balls.push({ p: new THREE.Vector3(x, y, z), r, life, max: life, color: new THREE.Color(color), grow });
  }

  private ring(x: number, z: number, r0: number, r1: number, life: number, color: number): void {
    if (this.rings.length >= RING_CAP) this.rings.shift();
    this.rings.push({ p: new THREE.Vector3(x, 0.3, z), r0, r1, life, max: life, color: new THREE.Color(color) });
  }

  private targetPos(id: number, fallbackX: number, fallbackZ: number): THREE.Vector3 {
    const p = this.positions.get(id);
    return p ? p.clone() : new THREE.Vector3(fallbackX, 1, fallbackZ);
  }

  handle(events: GameEvent[], s: GameState): void {
    let budget = 300; // per-frame spawn budget
    for (const e of events) {
      if (budget <= 0) break;
      switch (e.t) {
        case 'fire': {
          budget--;
          const t = s.turrets.find((x) => x.id === e.turretId);
          const muzzle = new THREE.Vector3(e.x, 2.2, e.z);
          if (e.type === 'pulse') {
            const to = this.targetPos(e.targetIds[0] ?? -1, e.tx, e.tz);
            this.beam(muzzle, to, e.branch === 'B' ? 0.35 : 0.18, e.branch === 'B' ? 0.12 : 0.06, C.tracer, 2.5);
          } else if (e.type === 'lance') {
            const to = new THREE.Vector3(e.tx, 1.2, e.tz);
            if (t && t.level === 4 && t.branch === 'B') {
              const tp = this.targetPos(e.targetIds[0] ?? -1, e.tx, e.tz);
              this.beam(muzzle, tp, 0.2, 0.07, C.lanceHalo, 2.5);
            } else {
              this.beam(muzzle, to, 1.6, 0.22, C.lanceHalo, 1.6);
              this.beam(muzzle, to, 0.5, 0.22, C.lanceCore, 3);
            }
          } else if (e.type === 'arc') {
            let prev = new THREE.Vector3(e.x, 4.9, e.z);
            for (const id of e.targetIds) {
              const to = this.targetPos(id, e.tx, e.tz);
              // jagged: 3 sub-segments
              let a = prev;
              for (let k = 1; k <= 3; k++) {
                const b = prev.clone().lerp(to, k / 3);
                if (k < 3) b.add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2));
                this.beam(a, b, 0.14, 0.12, C.arc, 3);
                a = b;
              }
              prev = to;
            }
          } else if (e.type === 'stasis') {
            const range = t ? TURRETS.stasis.branches.A.range : 11;
            this.ring(e.x, e.z, 1, range, 0.5, C.shield);
          } else if (e.type === 'mortar') {
            this.ball(e.x, 2.6, e.z, 0.6, 0.08, 0xffc46b, 1.6);
          }
          break;
        }
        case 'explode': {
          budget -= 2;
          const colors: Record<string, number> = { orbital: 0xbfefff, overload: 0x7df3ff, flak: 0xffe14a, missile: 0xffd0a0 };
          const col = colors[e.kind] ?? 0xff8a1f;
          this.ball(e.x, 0.6, e.z, e.r, e.kind === 'orbital' ? 0.6 : 0.32, col);
          this.ring(e.x, e.z, e.r * 0.5, e.r * 1.4, 0.4, col);
          if (e.kind === 'orbital') {
            this.beam(new THREE.Vector3(e.x, 90, e.z), new THREE.Vector3(e.x, 0, e.z), 2, 0.3, 0xffffff, 3);
            this.ring(e.x, e.z, 2, 14, 0.7, 0xffffff);
          }
          break;
        }
        case 'death': {
          budget--;
          const y = e.flying ? FLYER_ALTITUDE[e.type] ?? 6 : 1;
          this.ball(e.x, y, e.z, e.type === 'walker' || e.type === 'leviathan' ? 4 : 1.2, 0.18, C.enemyEmissive);
          break;
        }
        case 'shieldBreak':
          this.ball(e.x, 1.2, e.z, 1.8, 0.15, C.shield);
          break;
        case 'bossSurface':
          this.ring(e.x, e.z, 2, 12, 0.8, 0xffd9a0);
          this.ball(e.x, 1, e.z, 4, 0.4, 0xd9a066);
          break;
        case 'leak':
          this.ball(47, 3, 0, 3, 0.3, C.danger);
          break;
        case 'cannonFire':
          this.ball(50, 13, 0, 1.4, 0.08, 0xffe0a0, 1.5);
          break;
        case 'build':
          this.ring(s.pads[e.padId]!.x, s.pads[e.padId]!.z, 1, 4, 0.35, C.soliteOrange);
          break;
        case 'upgrade':
          this.ring(s.pads[e.padId]!.x, s.pads[e.padId]!.z, 1, 5, 0.45, C.good);
          break;
        default:
          break;
      }
    }
  }

  update(dt: number, s: GameState, time: number): void {
    // beams
    let n = 0;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      b.life -= dt;
      if (b.life <= 0) { this.beams.splice(i, 1); continue; }
      const k = b.life / b.max;
      const len = this.v.copy(b.b).sub(b.a).length();
      if (len < 1e-3) continue;
      this.q.setFromUnitVectors(this.zAxis, this.v.normalize());
      this.s.set(b.w * k, b.w * k, len);
      this.m.compose(b.a, this.q, this.s);
      this.beamMesh.setMatrixAt(n, this.m);
      this.c.copy(b.color).multiplyScalar(k);
      this.beamMesh.setColorAt(n, this.c);
      n++;
    }
    this.finish(this.beamMesh, n);
    // balls
    n = 0;
    this.q.identity();
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]!;
      b.life -= dt;
      if (b.life <= 0) { this.balls.splice(i, 1); continue; }
      const k = b.life / b.max;
      const grow = Math.min(1, (1 - k) * 4);
      this.s.setScalar(b.r * (0.3 + 0.7 * grow) * (b.grow !== 1 ? b.grow : 1));
      this.m.compose(b.p, this.q, this.s);
      this.ballMesh.setMatrixAt(n, this.m);
      this.c.copy(b.color).multiplyScalar(1.6 * k);
      this.ballMesh.setColorAt(n, this.c);
      n++;
    }
    this.finish(this.ballMesh, n);
    // rings
    n = 0;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.life -= dt;
      if (r.life <= 0) { this.rings.splice(i, 1); continue; }
      const k = r.life / r.max;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - k);
      this.s.set(rad, 1, rad);
      this.m.compose(r.p, this.q, this.s);
      this.ringMesh.setMatrixAt(n, this.m);
      this.c.copy(r.color).multiplyScalar(1.5 * k);
      this.ringMesh.setColorAt(n, this.c);
      n++;
    }
    this.finish(this.ringMesh, n);
    // orbital telegraph
    const p = s.abilities.orbital.pending;
    if (p) {
      const k = Math.max(0, p.t / 0.6);
      this.telegraph.visible = true;
      this.telegraph.position.set(p.x, 0.4, p.z);
      this.telegraph.scale.setScalar(7 * (0.2 + 0.8 * k) + Math.sin(time * 30) * 0.1);
    } else this.telegraph.visible = false;
  }

  private finish(mesh: THREE.InstancedMesh, n: number): void {
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.beams.length = 0;
    this.balls.length = 0;
    this.rings.length = 0;
  }
}

// Enemies: one InstancedMesh per type + walker legs, flitwing wings, leviathan segments, shield shells, HP bars.
// Per-enemy juice state: hit flash, squash, knockback overshoot, shield flicker, dying corpses.
import * as THREE from 'three';
import { ENEMY_CAP } from '../sim/constants';
import { BOSS, ENEMIES, ENEMY_TYPES } from '../sim/data/enemies';
import { laneOf, mapOf } from '../sim/map';
import { lookOf } from './looks';
import { directionAt, normalAt, pointAt } from '../sim/path';
import type { Enemy, EnemyType, GameState, Vec2 } from '../sim/types';
import {
  ENEMY_SCALE, ENEMY_TINT, FLYER_ALTITUDE, enemyGeometry, leviathanSegmentGeometry, walkerLegGeometry, wingGeometry,
} from './geometry/builders';
import { glowMaterial } from './materials';
import { HEAT_DECAY, HEAT_MAX, groupFlashK, hitFlashAmp } from './post/readability';
import { ENEMY_MODELS } from './models/enemies';
import { COLOSSUS_BAR_Y, COLOSSUS_CORE, COLOSSUS_SCALE } from './models/enemies/colossus';
import type { EnemyModel, EnemyParts } from './models/types';

const modelOf = (type: EnemyType): EnemyModel | undefined => (ENEMY_MODELS as Partial<Record<EnemyType, EnemyModel>>)[type];

const MAX_BOSSES = 8;
const CORPSE_CAP = 32;
/** Storm rim light: base rim × (1 + STORM_RIM), blended toward a cool white. */
const STORM_RIM = 1.6;
const STORM_RIM_COL = new THREE.Color(0.75, 0.85, 1.0);
/** MAPS2 flood tumble duration (the sim stun is 1.2 s). */
const SWEEP_T = 0.9;

interface Fx { flash: number; heat: number; squash: number; shieldHit: number; kb: number; kbAmt: number; yaw: number; seen: number; stunSpark: number }
interface Corpse { type: EnemyType; x: number; y: number; z: number; yaw: number; t: number; max: number }

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow = true): { mesh: THREE.InstancedMesh; flash: THREE.InstancedBufferAttribute } {
  const flash = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iFlash', flash);
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  return { mesh, flash };
}

function shieldGeometry(): THREE.BufferGeometry {
  const ig = new THREE.IcosahedronGeometry(1, 2);
  const g = ig.index ? ig.toNonIndexed() : ig;
  const n = g.attributes.position!.count;
  const bary = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) bary[i * 3 + (i % 3)] = 1;
  g.setAttribute('bary', new THREE.BufferAttribute(bary, 3));
  return g;
}

/** Sand Colossus plate HP left / total (sim e.data p0..p2, pm). */
function colossusArmour(e: Enemy): { left: number; max: number } {
  const d = e.data;
  if (!d) return { left: 0, max: 0 };
  const pm = d.pm ?? 0;
  return { left: (d.p0 ?? 0) + (d.p1 ?? 0) + (d.p2 ?? 0), max: pm * 3 };
}

export class EnemyViews {
  private meshes = new Map<EnemyType, THREE.InstancedMesh>();
  private flashes = new Map<EnemyType, THREE.InstancedBufferAttribute>();
  private legs: THREE.InstancedMesh;
  private legFlash: THREE.InstancedBufferAttribute;
  private wings: THREE.InstancedMesh;
  private wingFlash: THREE.InstancedBufferAttribute;
  private segments: THREE.InstancedMesh;
  private segFlash: THREE.InstancedBufferAttribute;
  private ripples: THREE.InstancedMesh;
  private shields: THREE.InstancedMesh;
  private shieldA: THREE.InstancedBufferAttribute;
  private bars: THREE.InstancedMesh;
  private barBg: THREE.InstancedMesh;
  private fx = new Map<number, Fx>();
  private corpses: Corpse[] = [];
  /** Last rendered world position per enemy id (body centre), used by fx for beams/arcs. */
  readonly lastPos = new Map<number, THREE.Vector3>();
  /** Leviathan segment world positions per boss id (for the death chain). */
  readonly segPos = new Map<number, THREE.Vector3[]>();
  /** Burrowed bosses this frame (for dust plumes). */
  readonly burrowed: { id: number; x: number; z: number; near: number }[] = [];
  private frame = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private fwd = new THREE.Vector3(0, 0, 1);
  private right = new THREE.Vector3(1, 0, 0);
  private col = new THREE.Color();
  private stunCol = new THREE.Color(0x9ad8ff);
  private tmp: Vec2 = { x: 0, z: 0 };
  private tmpN: Vec2 = { x: 0, z: 0 };
  private tmpD: Vec2 = { x: 0, z: 0 };
  private counts: Record<string, number> = {};
  /** Extra instanced parts of phase-3 models (render/models/types.ts EnemyParts). */
  private extraParts = new Map<EnemyType, EnemyParts>();
  /** Reduced-flash setting (fx/juice.ts setFlashScale): scales the per-instance hit flash. */
  flashScale = 1;
  /** Enemies flashing last frame, and this frame's count (group flash budget, groupFlashK). */
  private flashingPrev = 0;
  private flashing = 0;
  /** Storm amount (eased) for the storm rim light. */
  private storm = 0;
  private readonly rimBase: THREE.Color;
  private readonly rimU: { value: THREE.Color };

  constructor(scene: THREE.Scene) {
    const mat = glowMaterial({ instanced: true, roughness: 0.6, metalness: 0.35, glowIntensity: 3.2, rim: 0xc0603a, gameplay: true });
    this.rimU = mat.userData.u.uRim;
    this.rimBase = this.rimU.value.clone();
    for (const type of ENEMY_TYPES) {
      const cap = ENEMIES[type].boss ? MAX_BOSSES : ENEMY_CAP + (type === 'walker' ? CORPSE_CAP : 0);
      const { mesh, flash } = instanced(enemyGeometry(type), mat, cap, !(type in FLYER_ALTITUDE));
      scene.add(mesh);
      this.meshes.set(type, mesh);
      this.flashes.set(type, flash);
      const parts = modelOf(type)?.parts?.(scene, mat);
      if (parts) this.extraParts.set(type, parts);
    }
    ({ mesh: this.legs, flash: this.legFlash } = instanced(walkerLegGeometry(), mat, (ENEMY_CAP + CORPSE_CAP) * 2));
    ({ mesh: this.wings, flash: this.wingFlash } = instanced(wingGeometry(), mat, ENEMY_CAP * 2, false));
    ({ mesh: this.segments, flash: this.segFlash } = instanced(leviathanSegmentGeometry(), mat, MAX_BOSSES * BOSS.segments));
    scene.add(this.legs, this.wings, this.segments);

    const rippleGeo = new THREE.TorusGeometry(1, 0.35, 5, 18).rotateX(Math.PI / 2).scale(1, 0.5, 1);
    this.ripples = new THREE.InstancedMesh(rippleGeo, new THREE.MeshStandardMaterial({ color: 0xc8935c, roughness: 1 }), MAX_BOSSES * (BOSS.segments + 2));
    this.ripples.count = 0;
    this.ripples.frustumCulled = false;
    this.ripples.receiveShadow = true;
    scene.add(this.ripples);

    const sg = shieldGeometry();
    this.shieldA = new THREE.InstancedBufferAttribute(new Float32Array(ENEMY_CAP * 2), 2).setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('iShield', this.shieldA);
    const smat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(0x6ae0ff) }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 bary; attribute vec2 iShield;
        varying vec3 vBary; varying vec2 vS; varying float vFres; varying float vY;
        void main() {
          vBary = bary; vS = iShield; vY = position.y;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * position);
          vec3 v = normalize(cameraPosition - wp.xyz);
          vFres = pow(1.0 - abs(dot(n, v)), 2.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol; uniform float uTime;
        varying vec3 vBary; varying vec2 vS; varying float vFres; varying float vY;
        void main() {
          float e = min(min(vBary.x, vBary.y), vBary.z);
          float edge = 1.0 - smoothstep(0.0, 0.06, e);
          float scan = 0.5 + 0.5 * sin(vY * 9.0 - uTime * 6.0);
          float a = vS.x * (0.25 + vFres * 0.9 + edge * 0.5 * (0.6 + 0.4 * scan)) + vS.y * (0.5 + edge * 1.5);
          gl_FragColor = vec4(uCol * a, 1.0);
        }`,
    });
    this.shields = new THREE.InstancedMesh(sg, smat, ENEMY_CAP);
    this.shields.count = 0;
    this.shields.frustumCulled = false;
    this.shields.renderOrder = 12;
    scene.add(this.shields);

    // health bars are HUD: never fogged (storm readability, release review #1 S2)
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, depthTest: false, transparent: true, fog: false });
    this.bars = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.32).translate(0.5, 0, 0), barMat, ENEMY_CAP);
    this.bars.setColorAt(0, new THREE.Color(1, 1, 1));
    this.bars.count = 0;
    this.bars.frustumCulled = false;
    this.bars.renderOrder = 30;
    this.barBg = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ color: 0x120c0a, transparent: true, opacity: 0.75, depthTest: false, fog: false }), ENEMY_CAP);
    this.barBg.count = 0;
    this.barBg.frustumCulled = false;
    this.barBg.renderOrder = 29;
    scene.add(this.barBg, this.bars);
  }

  private fxOf(id: number): Fx {
    let f = this.fx.get(id);
    if (!f) { f = { flash: 0, heat: 0, squash: 0, shieldHit: 0, kb: 0, kbAmt: 0, yaw: NaN, seen: 0, stunSpark: 0 }; this.fx.set(id, f); }
    return f;
  }

  onHit(id: number, shield: boolean): void {
    const f = this.fxOf(id);
    if (shield) f.shieldHit = 0.15;
    else { f.flash = 0.14; f.squash = 0.08; f.heat = Math.min(HEAT_MAX, f.heat + 1); }
  }

  onShieldBreak(id: number): void { const f = this.fxOf(id); f.flash = 0.2; f.shieldHit = 0; }
  onKnockback(id: number, amount: number): void { const f = this.fxOf(id); f.kb = 0.15; f.kbAmt = amount; }

  /** Keep a dying body visible (glowing) for `dur` seconds (walker stagger-glow). */
  addCorpse(type: EnemyType, x: number, z: number, yaw: number, dur: number): void {
    if (this.corpses.length >= CORPSE_CAP) this.corpses.shift();
    this.corpses.push({ type, x, y: 0, z, yaw, t: dur, max: dur });
  }

  yawOf(id: number): number { return this.fx.get(id)?.yaw ?? 0; }

  /** MAPS2 flood: tumble enemy `id` from where the water caught it to its new (bank) position over 0.9 s. */
  private swept = new Map<number, { x: number; z: number; t: number; lift: number }>();
  /** Tumble from (fromX, fromZ) to the enemy's position. `lift`: arc height (CAMPAIGN: a vent throw pops high). */
  onSwept(id: number, fromX: number, fromZ: number, lift = 1.4): void {
    this.swept.set(id, { x: fromX, z: fromZ, t: SWEEP_T, lift });
  }

  private put(type: EnemyType, m: THREE.Matrix4, color: THREE.Color, flash: number): void {
    const mesh = this.meshes.get(type)!;
    const i = this.counts[type] ?? 0;
    if (i >= mesh.instanceMatrix.count) return;
    this.counts[type] = i + 1;
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color);
    (this.flashes.get(type)!.array as Float32Array)[i] = flash;
  }

  sync(s: GameState, dt: number, time: number, cameraYaw: number): void {
    this.frame++;
    for (const t of ENEMY_TYPES) this.counts[t] = 0;
    let legN = 0, wingN = 0, segN = 0, ripN = 0, shieldN = 0, barN = 0;
    this.burrowed.length = 0;
    const look = lookOf(mapOf(s));
    const bossTint = look.bossTint;
    const lift = look.unitLift; // MAPS2 night readability
    const groupK = groupFlashK(this.flashingPrev) * this.flashScale;
    this.flashing = 0;
    // storm: a brighter, cooler fresnel rim lifts enemy silhouettes off the storm fog (release review #1 S2)
    this.storm += ((s.storm ? 1 : 0) - this.storm) * Math.min(1, dt / 1.5);
    this.rimU.value.copy(this.rimBase).multiplyScalar(1 + STORM_RIM * this.storm).lerp(STORM_RIM_COL, 0.35 * this.storm);
    const legF = this.legFlash.array as Float32Array;
    const wingF = this.wingFlash.array as Float32Array;
    const segF = this.segFlash.array as Float32Array;
    const shA = this.shieldA.array as Float32Array;
    for (const parts of this.extraParts.values()) parts.begin();

    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const def = ENEMIES[e.type];
      const f = this.fxOf(e.id);
      f.seen = this.frame;
      const lane = laneOf(s, e.lane);
      const dir = directionAt(lane, e.dist, this.tmp);
      const targetYaw = Math.atan2(dir.x, dir.z);
      if (Number.isNaN(f.yaw)) f.yaw = targetYaw;
      let dy = targetYaw - f.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      f.yaw += dy * Math.min(1, dt * (def.boss ? 3 : 10));
      // timers
      if (f.flash > 0) f.flash = Math.max(0, f.flash - dt);
      if (f.heat > 0) f.heat = Math.max(0, f.heat - dt * HEAT_DECAY);
      if (f.squash > 0) f.squash = Math.max(0, f.squash - dt);
      if (f.shieldHit > 0) f.shieldHit = Math.max(0, f.shieldHit - dt);
      if (f.kb > 0) f.kb = Math.max(0, f.kb - dt);
      const stunned = e.stunT > 0;
      const slowK = stunned ? 0 : 1 - e.slow * 0.6;
      // knockback overshoot: extra 30% backwards, settles in 150 ms
      const kbOff = f.kb > 0 ? f.kbAmt * 0.3 * (f.kb / 0.15) : 0;
      let x = e.x - dir.x * kbOff;
      let z = e.z - dir.z * kbOff;
      let y = FLYER_ALTITUDE[e.type] ?? 0;
      const ph = time * slowK + e.id * 1.7;
      if (def.flying) y += Math.sin(ph * 2.2) * 0.35;
      else if (e.type === 'raider' || e.type === 'shieldbearer') y += Math.abs(Math.sin(ph * 7)) * 0.18 * slowK;
      else if (e.type === 'scuttler') y += Math.abs(Math.sin(ph * 14)) * 0.1 * slowK;
      else if (e.type === 'walker') y += Math.abs(Math.sin(ph * 2.6)) * 0.35 * slowK;
      else { const bob = modelOf(e.type)?.bob; if (bob) y += bob(ph) * slowK; }
      // MAPS2 flood tumble: ease from the catch point to the bank with a hop and a roll
      const sw = this.swept.size > 0 ? this.swept.get(e.id) : undefined;
      let roll = 0;
      if (sw) {
        sw.t -= dt;
        if (sw.t <= 0) this.swept.delete(e.id);
        else {
          const k = sw.t / SWEEP_T;
          const ease = k * k;
          x += (sw.x - x) * ease;
          z += (sw.z - z) * ease;
          y += Math.sin((1 - k) * Math.PI) * sw.lift;
          roll = (1 - k) * Math.PI * 3;
        }
      }
      const scale = ENEMY_SCALE[e.type];
      const sq = (f.squash > 0 ? f.squash / 0.08 : 0) * (e.type === 'colossus' ? 0.12 : 1);
      this.sc.set(scale * (1 + 0.15 * sq), scale * (1 - 0.12 * sq), scale * (1 + 0.15 * sq));
      this.q.setFromAxisAngle(this.up, f.yaw);
      if (e.type === 'gunship') { this.q2.setFromAxisAngle(this.fwd, Math.sin(ph * 0.9) * 0.08); this.q.multiply(this.q2); }
      if (stunned && !def.boss) { this.q2.setFromAxisAngle(this.fwd, Math.sin(time * 40 + e.id) * 0.08); this.q.multiply(this.q2); }
      if (roll !== 0) { this.q2.setFromAxisAngle(this.fwd, roll); this.q.multiply(this.q2); }
      // the Sand Colossus is hit by everything at once: a soft flicker instead of a white-out
      // sustained fire fatigues the flash (hitFlashAmp): a group under every gun reads as hit, not as a white blob
      // and a chain hit on a packed group shares one flash budget (groupFlashK)
      if (f.flash > 0) this.flashing++;
      const flash = (f.flash > 0 ? Math.min(1, f.flash / 0.08) : 0) * (e.type === 'colossus' ? 0.05 : hitFlashAmp(f.heat)) * groupK;
      this.col.setHex(ENEMY_TINT[e.type]);
      if (bossTint && def.boss) { this.col.r *= bossTint[0]; this.col.g *= bossTint[1]; this.col.b *= bossTint[2]; }
      if (lift) { this.col.r *= lift[0]; this.col.g *= lift[1]; this.col.b *= lift[2]; }
      if (stunned) this.col.lerp(this.stunCol, 0.55);
      else if (e.slow > 0) this.col.lerp(this.stunCol, 0.25);

      let lp = this.lastPos.get(e.id);
      if (!lp) { lp = new THREE.Vector3(); this.lastPos.set(e.id, lp); }

      if (e.type === 'leviathan') {
        const burrowed = e.burrowed;
        // surfacing animation: rise during the first second; sink during the last 0.8 s
        let rise = 1;
        if (!burrowed) rise = Math.min(1, e.cycleT / 0.9) * Math.min(1, (BOSS.surfaceTime - e.cycleT) / 0.8);
        const headY = burrowed ? -4.5 : -3.2 + rise * 5.0 + Math.sin(time * 1.6) * 0.3;
        this.p.set(x, headY, z);
        this.q2.setFromAxisAngle(this.right, burrowed ? 0 : -0.25 * rise + Math.sin(time * 1.3) * 0.05);
        this.q.multiply(this.q2);
        this.m.compose(this.p, this.q, this.sc);
        this.put('leviathan', this.m, this.col, flash);
        lp.set(x, Math.max(1.5, headY + 1), z);
        let segs = this.segPos.get(e.id);
        if (!segs) { segs = Array.from({ length: BOSS.segments }, () => new THREE.Vector3()); this.segPos.set(e.id, segs); }
        for (let k = 1; k <= BOSS.segments; k++) {
          const d = e.dist - k * BOSS.segmentSpacing * scale;
          if (d < 0) { segs[k - 1]!.set(x, -10, z); continue; }
          pointAt(lane, d, this.tmp);
          normalAt(lane, d, this.tmpN);
          const dd = directionAt(lane, d, this.tmpD);
          const sx = this.tmp.x + this.tmpN.x * e.offset;
          const sz = this.tmp.z + this.tmpN.z * e.offset;
          const wave = Math.sin(time * 2.2 - k * 0.55);
          const kr = Math.max(0, Math.min(1, rise * 1.4 - k * 0.04));
          const sy = burrowed ? -4.5 : -3.4 + kr * (4.2 + wave * 0.9) - k * 0.08;
          segs[k - 1]!.set(sx, Math.max(0.5, sy), sz);
          this.p.set(sx, sy, sz);
          this.q.setFromAxisAngle(this.up, Math.atan2(dd.x, dd.z));
          this.q2.setFromAxisAngle(this.right, -Math.cos(time * 2.2 - k * 0.55) * 0.18 * kr);
          this.q.multiply(this.q2);
          this.sc.setScalar(scale * (1 - k * 0.028));
          this.m.compose(this.p, this.q, this.sc);
          this.segments.setMatrixAt(segN, this.m);
          this.segments.setColorAt(segN, this.col);
          segF[segN] = flash * Math.max(0, 1 - k * 0.12);
          segN++;
          if ((burrowed || kr < 0.6) && k % 2 === 0 && ripN < this.ripples.instanceMatrix.count) {
            this.p.set(sx, 0.05, sz);
            const pulse = 0.5 + 0.5 * Math.sin(time * 5 + k);
            this.sc.set(2.2 + pulse * 0.6, 0.6 + pulse * 0.5, 2.2 + pulse * 0.6);
            this.m.compose(this.p, this.q.identity(), this.sc);
            this.ripples.setMatrixAt(ripN++, this.m);
          }
        }
        if (burrowed || rise < 0.6) {
          this.p.set(x, 0.05, z);
          this.sc.set(3.6 + Math.sin(time * 7) * 0.4, 1.2, 3.6 + Math.cos(time * 6) * 0.4);
          this.m.compose(this.p, this.q.identity(), this.sc);
          if (ripN < this.ripples.instanceMatrix.count) this.ripples.setMatrixAt(ripN++, this.m);
        }
        if (burrowed) this.burrowed.push({ id: e.id, x, z, near: e.cycleT / BOSS.burrowTime });
      } else {
        this.p.set(x, y, z);
        this.m.compose(this.p, this.q, this.sc);
        this.put(e.type, this.m, this.col, flash);
        this.extraParts.get(e.type)?.put(e, this.m, this.col, flash, time);
        if (e.type === 'colossus') lp.set(x, COLOSSUS_CORE.y * COLOSSUS_SCALE, z); // beams and fx aim at the chest
        else lp.set(x, def.flying ? y : 1.1 * scale + (e.type === 'walker' ? 3.5 : e.type === 'crawler' ? -0.3 : 0), z);
        if (e.type === 'walker') {
          legN = this.walkerLegs(x, y, z, f.yaw, scale, ph * 2.6 * slowK, flash, legN, legF);
        } else if (e.type === 'flitwing') {
          const flap = Math.sin(time * 16 + e.id) * 0.6 * (stunned ? 0.2 : 1);
          for (const side of [1, -1]) {
            this.q.setFromAxisAngle(this.up, f.yaw);
            this.q2.setFromAxisAngle(this.fwd, side * flap + (side < 0 ? Math.PI : 0));
            this.q.multiply(this.q2);
            this.p.set(x, y + 0.1, z);
            this.sc.setScalar(scale);
            this.m.compose(this.p, this.q, this.sc);
            this.wings.setMatrixAt(wingN, this.m);
            this.wings.setColorAt(wingN, this.col);
            wingF[wingN++] = flash;
          }
        }
      }

      // shield shell
      if (e.shield > 0 || f.shieldHit > 0) {
        const frac = e.maxShield > 0 ? e.shield / e.maxShield : 0;
        const r = def.radius * 2.0 * scale;
        this.p.set(x, def.flying ? y : r * 0.75, z);
        this.sc.setScalar(r * (0.9 + 0.1 * frac + (f.shieldHit > 0 ? 0.06 : 0)));
        this.m.compose(this.p, this.q.identity(), this.sc);
        this.shields.setMatrixAt(shieldN, this.m);
        const hk = f.shieldHit > 0 ? Math.sin((1 - f.shieldHit / 0.15) * Math.PI) : 0;
        const flicker = 0.75 + 0.25 * Math.sin(time * 31 + e.id * 3.1);
        shA[shieldN * 2] = (0.25 + 0.75 * frac) * flicker * (e.shield > 0 ? 1 : 0);
        shA[shieldN * 2 + 1] = hk * 0.9;
        shieldN++;
      }

      // hp bar
      // the Sand Colossus bar counts its armour plates too (plates first, then the core)
      const armour = e.type === 'colossus' ? colossusArmour(e) : null;
      if (!e.burrowed && (e.hp < e.maxHp || (e.maxShield > 0 && e.shield < e.maxShield) || (armour && armour.left < armour.max))) {
        const frac = armour ? Math.max(0, (e.hp + armour.left) / (e.maxHp + armour.max)) : Math.max(0, e.hp / e.maxHp);
        const w = Math.max(1.6, def.radius * 2.2) * (def.boss ? 2.2 : 1);
        const top = def.flying ? y + 2.0 : e.type === 'colossus' ? COLOSSUS_BAR_Y : def.boss ? 8.5 : e.type === 'walker' ? 7.6 * scale : def.radius * 2.4 + 1.6;
        this.q.setFromAxisAngle(this.up, cameraYaw);
        this.q2.setFromAxisAngle(this.right, -0.9);
        this.q.multiply(this.q2);
        this.p.set(x, top, z);
        this.sc.set(w + 0.2, def.boss ? 1.6 : 1, 1);
        this.m.compose(this.p, this.q, this.sc);
        this.barBg.setMatrixAt(barN, this.m);
        // fill starts at the left edge
        this.p.set(x - Math.cos(cameraYaw) * w * 0.5, top, z + Math.sin(cameraYaw) * w * 0.5);
        this.sc.set(Math.max(0.02, w * frac), def.boss ? 1.6 : 1, 1);
        this.m.compose(this.p, this.q, this.sc);
        this.bars.setMatrixAt(barN, this.m);
        if (frac > 0.5) this.col.setRGB(0.5 + (1 - frac) * 1.6, 1.0, 0.45);
        else this.col.setRGB(1.0, 0.25 + frac * 1.5, 0.15);
        if (e.stunT > 0) this.col.setRGB(0.6, 0.85, 1);
        this.bars.setColorAt(barN, this.col);
        barN++;
      }
    }

    // corpses (stagger-glow before the big death explosion)
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]!;
      c.t -= dt;
      if (c.t <= 0) { this.corpses.splice(i, 1); continue; }
      const k = 1 - c.t / c.max;
      const scale = ENEMY_SCALE[c.type];
      this.q.setFromAxisAngle(this.up, c.yaw + Math.sin(time * 60) * 0.05 * k);
      this.q2.setFromAxisAngle(this.right, k * 0.2);
      this.q.multiply(this.q2);
      this.p.set(c.x + Math.sin(time * 71) * 0.12, c.y - k * 0.4, c.z + Math.cos(time * 67) * 0.12);
      this.sc.setScalar(scale * (1 + k * 0.08));
      this.m.compose(this.p, this.q, this.sc);
      this.col.setRGB(1, 0.6, 0.5);
      // dying glow rides the flash channel: kept under the white-out level and on the flash budget (S2)
      const glow = (0.3 + k * 0.7 + Math.sin(time * 50) * 0.15) * this.flashScale;
      this.put(c.type, this.m, this.col, glow);
      if (c.type === 'walker') legN = this.walkerLegs(c.x, c.y - k * 0.4, c.z, c.yaw, scale, 0, glow, legN, legF);
    }

    this.flashingPrev = this.flashing;
    for (const [type, mesh] of this.meshes) {
      mesh.count = this.counts[type] ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.flashes.get(type)!.needsUpdate = true;
    }
    for (const parts of this.extraParts.values()) parts.end();
    this.fin(this.legs, legN, this.legFlash);
    this.fin(this.wings, wingN, this.wingFlash);
    this.fin(this.segments, segN, this.segFlash);
    this.ripples.count = ripN;
    this.ripples.instanceMatrix.needsUpdate = true;
    this.shields.count = shieldN;
    this.shields.instanceMatrix.needsUpdate = true;
    this.shieldA.needsUpdate = true;
    (this.shields.material as THREE.ShaderMaterial).uniforms.uTime!.value = time;
    this.bars.count = barN;
    this.barBg.count = barN;
    this.bars.instanceMatrix.needsUpdate = true;
    this.barBg.instanceMatrix.needsUpdate = true;
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;

    // prune per-enemy state a little after death so same-frame fx can still read positions
    if (this.frame % 30 === 0) {
      for (const [id, f] of this.fx) {
        if (this.frame - f.seen > 30) { this.fx.delete(id); this.lastPos.delete(id); this.segPos.delete(id); }
      }
    }
  }

  private walkerLegs(x: number, y: number, z: number, yaw: number, scale: number, ph: number, flash: number, n: number, legF: Float32Array): number {
    for (const side of [1, -1]) {
      const swing = Math.sin(ph + (side > 0 ? 0 : Math.PI)) * 0.45;
      this.q.setFromAxisAngle(this.up, yaw);
      this.q2.setFromAxisAngle(this.right, swing);
      this.q.multiply(this.q2);
      const ox = Math.cos(yaw) * 0.85 * side * scale;
      const oz = -Math.sin(yaw) * 0.85 * side * scale;
      this.p.set(x + ox, y + 4.0 * scale, z + oz);
      this.sc.setScalar(scale);
      this.m.compose(this.p, this.q, this.sc);
      if (n >= this.legs.instanceMatrix.count) return n;
      this.legs.setMatrixAt(n, this.m);
      this.legs.setColorAt(n, this.col);
      legF[n++] = flash;
    }
    return n;
  }

  private fin(mesh: THREE.InstancedMesh, n: number, flash: THREE.InstancedBufferAttribute): void {
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    flash.needsUpdate = true;
  }

  /** Visual position for an enemy (for fx), falling back to sim coordinates. */
  posOf(e: Enemy | undefined, id: number, out: THREE.Vector3, fx = 0, fz = 0): THREE.Vector3 {
    const lp = this.lastPos.get(id);
    if (lp) return out.copy(lp);
    if (e) return out.set(e.x, ENEMIES[e.type].flying ? FLYER_ALTITUDE[e.type] ?? 6 : 1, e.z);
    return out.set(fx, 1, fz);
  }

  clear(): void {
    this.swept.clear();
    this.lastPos.clear();
    this.fx.clear();
    this.segPos.clear();
    this.corpses.length = 0;
  }
}

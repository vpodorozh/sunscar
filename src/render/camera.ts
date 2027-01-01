// Orbit camera rig (DESIGN §9): focus on the ground, fixed pitch, yaw + distance controls.
// Shake (rotational + translational) and a spring "kick" are applied additively after the rig.
import * as THREE from 'three';
import type { ShakeOffsets } from '../fx/shake';

const PITCH = THREE.MathUtils.degToRad(52);
const DEFAULT_FOCUS = new THREE.Vector2(-6, 0);
const DEFAULT_DIST = 105;
const BASE_FOV = 40;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 1, 1400);
  focus = DEFAULT_FOCUS.clone();
  yaw = 0;
  distance = DEFAULT_DIST;
  targetDistance = DEFAULT_DIST;
  /** Additive translation offset (shake). */
  readonly offset = new THREE.Vector3();
  /** Rotational shake (radians). */
  readonly rot = { yaw: 0, pitch: 0, roll: 0 };
  /** Spring kick (camera-kick on cannon fire). */
  readonly kick = new THREE.Vector3();
  private kickVel = new THREE.Vector3();
  fovExtra = 0;
  private fovCur = 0;

  reset(): void {
    this.focus.copy(DEFAULT_FOCUS);
    this.yaw = 0;
    this.targetDistance = DEFAULT_DIST;
  }

  /** Pan in camera-relative screen axes (right, forward), world units. */
  pan(right: number, forward: number): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    this.focus.x += right * c - forward * s;
    this.focus.y += -right * s - forward * c;
    this.focus.x = THREE.MathUtils.clamp(this.focus.x, -60, 60);
    this.focus.y = THREE.MathUtils.clamp(this.focus.y, -40, 40);
  }

  zoom(delta: number): void {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + delta, 35, 120);
  }

  rotate(dYaw: number): void {
    this.yaw += dYaw;
  }

  /** Impulse the kick spring (world-space velocity). */
  impulse(x: number, y: number, z: number): void {
    this.kickVel.x += x;
    this.kickVel.y += y;
    this.kickVel.z += z;
  }

  setShake(o: ShakeOffsets): void {
    this.offset.set(o.x, o.y, o.z);
    this.rot.yaw = o.yaw;
    this.rot.pitch = o.pitch;
    this.rot.roll = o.roll;
  }

  update(dt: number): void {
    this.distance += (this.targetDistance - this.distance) * Math.min(1, 10 * dt);
    // spring: stiffness 120, damping 14 (DESIGN §10.1), sub-stepped for stability
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.kickVel.x += (-120 * this.kick.x - 14 * this.kickVel.x) * h;
      this.kickVel.y += (-120 * this.kick.y - 14 * this.kickVel.y) * h;
      this.kickVel.z += (-120 * this.kick.z - 14 * this.kickVel.z) * h;
      this.kick.addScaledVector(this.kickVel, h);
    }
    this.fovCur += (this.fovExtra - this.fovCur) * Math.min(1, dt * 4);
    const fov = BASE_FOV + this.fovCur;
    if (Math.abs(this.camera.fov - fov) > 1e-3) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.apply();
  }

  apply(): void {
    const h = Math.cos(PITCH) * this.distance;
    const cam = this.camera;
    const ox = this.offset.x + this.kick.x;
    const oy = this.offset.y + this.kick.y;
    const oz = this.offset.z + this.kick.z;
    cam.position.set(
      this.focus.x + Math.sin(this.yaw) * h + ox,
      Math.sin(PITCH) * this.distance + oy,
      this.focus.y + Math.cos(this.yaw) * h + oz,
    );
    cam.lookAt(this.focus.x + ox, oy, this.focus.y + oz);
    if (this.rot.yaw || this.rot.pitch || this.rot.roll) {
      cam.rotateY(this.rot.yaw);
      cam.rotateX(this.rot.pitch);
      cam.rotateZ(this.rot.roll);
    }
    cam.updateMatrixWorld();
  }

  private readonly v = new THREE.Vector3();
  /** World point → CSS pixels relative to the viewport. */
  worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * window.innerWidth, y: (-this.v.y * 0.5 + 0.5) * window.innerHeight };
  }

  /** Like worldToScreen, writes into `out`; returns false when behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    this.v.set(x, y, z).project(this.camera);
    out.x = (this.v.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-this.v.y * 0.5 + 0.5) * window.innerHeight;
    return this.v.z < 1;
  }

  /** Screen-space x in -1..1 for a world point (audio pan). */
  panOf(x: number, z: number): number {
    this.v.set(x, 0, z).project(this.camera);
    return Math.max(-1, Math.min(1, this.v.x));
  }

  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  /** CSS pixel → ground plane (y = 0) point, or null. */
  screenToGround(px: number, py: number): { x: number; z: number } | null {
    this.ndc.set((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const p = this.ray.ray.intersectPlane(this.plane, this.hit);
    return p ? { x: p.x, z: p.z } : null;
  }
}

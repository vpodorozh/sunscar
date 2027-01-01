// Orbit camera rig (DESIGN §9): focus on the ground, fixed pitch, yaw + distance controls.
import * as THREE from 'three';

const PITCH = THREE.MathUtils.degToRad(52);
const DEFAULT_FOCUS = new THREE.Vector2(-6, 0);
const DEFAULT_DIST = 105;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 800);
  focus = DEFAULT_FOCUS.clone();
  yaw = 0;
  distance = DEFAULT_DIST;
  targetDistance = DEFAULT_DIST;
  /** Additive offsets (shake / kick) applied after the rig, for M3. */
  readonly offset = new THREE.Vector3();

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

  update(dt: number): void {
    this.distance += (this.targetDistance - this.distance) * Math.min(1, 10 * dt);
    this.apply();
  }

  apply(): void {
    const h = Math.cos(PITCH) * this.distance;
    const cam = this.camera;
    cam.position.set(
      this.focus.x + Math.sin(this.yaw) * h + this.offset.x,
      Math.sin(PITCH) * this.distance + this.offset.y,
      this.focus.y + Math.cos(this.yaw) * h + this.offset.z,
    );
    cam.lookAt(this.focus.x + this.offset.x, this.offset.y, this.focus.y + this.offset.z);
    cam.updateMatrixWorld();
  }

  private readonly v = new THREE.Vector3();
  /** World point → CSS pixels relative to the viewport. */
  worldToScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * window.innerWidth, y: (-this.v.y * 0.5 + 0.5) * window.innerHeight };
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

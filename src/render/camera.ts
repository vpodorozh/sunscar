// Orbit camera rig (DESIGN §9): focus on the ground, fixed pitch, yaw + distance controls.
// Shake (rotational + translational) and a spring "kick" are applied additively after the rig.
import * as THREE from 'three';
import type { ShakeOffsets } from '../fx/shake';
import { CAMERA_PAN_INSET, getMap, playBoxOf } from '../sim/map';
import type { MapDef } from '../sim/types';

const PITCH = THREE.MathUtils.degToRad(52);
const DEFAULT_FOCUS = new THREE.Vector2(-6, 0);
/** Legacy landscape distance; also the reference for fog scaling. */
export const DEFAULT_DIST = 105;
const BASE_FOV = 40;
const MIN_DIST = 35;
const FIT_MAX_DIST = 600;

/**
 * Outline that must stay on screen at the default framing comes from the map (MapDef.cameraHull, MOBILE §A3); the
 * play box is its bbox (playBoxOf). Default hull: The Scar's, until CameraRig.setMap().
 */
export type Hull = readonly (readonly [number, number])[];
const DEFAULT_HULL: Hull = getMap('scar').cameraHull;
/** Portrait yaw: camera behind the fortress (+x), so the fortress sits at the bottom of the screen. */
export const PORTRAIT_YAW = Math.PI / 2;

export interface Insets { top: number; right: number; bottom: number; left: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export interface Framing { yaw: number; distance: number; focusX: number; focusZ: number; portrait: boolean }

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
  /** FOV punch (degrees), scaled by motionScale. */
  fovExtra = 0;
  private fovCur = 0;
  /** Screen-shake setting (0..1): scales the cannon kick and the FOV punch, like Trauma.scale scales shake. */
  motionScale = 1;
  /** Upper zoom clamp: fitted distance × 1.15 (never below the legacy 120). */
  maxDistance = 120;
  /** The fitted default framing for the current viewport. */
  framing: Framing = { yaw: 0, distance: DEFAULT_DIST, focusX: DEFAULT_FOCUS.x, focusZ: DEFAULT_FOCUS.y, portrait: false };
  /** Set by player pan/zoom/rotate; cleared by reset(). While set, viewport changes do not refit. */
  moved = false;
  private fitted = false;
  /** Framing outline + pan clamp of the current map. */
  private hull: Hull = DEFAULT_HULL;
  private panBox = { minX: -60, maxX: 60, minZ: -40, maxZ: 40 };

  /** Use a map's camera hull and pan clamp. The next frame() refits (and applies unless the player moved). */
  setMap(map: MapDef): void {
    this.hull = map.cameraHull;
    const b = map.bounds;
    this.panBox = {
      minX: b.min.x + CAMERA_PAN_INSET, maxX: b.max.x - CAMERA_PAN_INSET,
      minZ: b.min.z + CAMERA_PAN_INSET, maxZ: b.max.z - CAMERA_PAN_INSET,
    };
    this.moved = false;
  }

  reset(): void {
    const f = this.framing;
    this.focus.set(f.focusX, f.focusZ);
    this.yaw = f.yaw;
    this.targetDistance = f.distance;
    this.moved = false;
  }

  /**
   * Fit PLAY_BOX into the unobstructed rect (viewport minus insets) and store it as the default framing.
   * Applies it when the player has not moved the camera, on the first call, or on an orientation flip.
   * Returns true when the framing was applied.
   */
  frame(viewW: number, viewH: number, insets: Insets = NO_INSETS): boolean {
    const portrait = viewW / Math.max(1, viewH) < 1;
    const flipped = this.fitted && portrait !== this.framing.portrait;
    this.framing = fitFraming(viewW, viewH, insets, portrait, this.hull);
    this.maxDistance = Math.max(120, this.framing.distance * 1.15);
    const apply = !this.fitted || flipped || !this.moved;
    if (apply) {
      this.reset();
      if (!this.fitted || flipped) this.distance = this.targetDistance;
    }
    this.fitted = true;
    this.targetDistance = Math.min(this.targetDistance, this.maxDistance);
    return apply;
  }

  /** Pan in camera-relative screen axes (right, forward), world units. */
  pan(right: number, forward: number): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    this.panWorld(right * c - forward * s, -right * s - forward * c);
  }

  /** Pan by a world-space XZ delta (ground-anchored touch pan). */
  panWorld(dx: number, dz: number): void {
    this.focus.x = THREE.MathUtils.clamp(this.focus.x + dx, this.panBox.minX, this.panBox.maxX);
    this.focus.y = THREE.MathUtils.clamp(this.focus.y + dz, this.panBox.minZ, this.panBox.maxZ);
    this.moved = true;
  }

  zoom(delta: number): void {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + delta, MIN_DIST, this.maxDistance);
    this.moved = true;
  }

  /** Multiply the distance (pinch). `immediate` skips the smoothing so the pinch tracks the fingers. */
  zoomBy(factor: number, immediate = false): void {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * factor, MIN_DIST, this.maxDistance);
    if (immediate) this.distance = this.targetDistance;
    this.moved = true;
  }

  rotate(dYaw: number): void {
    this.yaw += dYaw;
    this.moved = true;
  }

  /** Impulse the kick spring (world-space velocity). */
  impulse(x: number, y: number, z: number): void {
    const k = this.motionScale;
    if (k <= 0) return;
    this.kickVel.x += x * k;
    this.kickVel.y += y * k;
    this.kickVel.z += z * k;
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
    this.fovCur += (this.fovExtra * this.motionScale - this.fovCur) * Math.min(1, dt * 4);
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

  get state(): { yaw: number; distance: number; focusX: number; focusZ: number } {
    return { yaw: this.yaw, distance: this.distance, focusX: this.focus.x, focusZ: this.focus.y };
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

// ---- framing solver (pure; no DOM) ----

const fitCam = new THREE.PerspectiveCamera(BASE_FOV, 1, 1, 1400);
const fitV = new THREE.Vector3();

function placeCamera(cam: THREE.PerspectiveCamera, fx: number, fz: number, yaw: number, dist: number): void {
  const h = Math.cos(PITCH) * dist;
  cam.position.set(fx + Math.sin(yaw) * h, Math.sin(PITCH) * dist, fz + Math.cos(yaw) * h);
  cam.lookAt(fx, 0, fz);
  cam.updateMatrixWorld();
}

/** Pixel bbox of the hull points for a camera; null if a point is behind the camera. */
function cornerBox(cam: THREE.PerspectiveCamera, w: number, h: number, hull: Hull): { l: number; r: number; t: number; b: number } | null {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (const [x, z] of hull) {
    fitV.set(x, 0, z).project(cam);
    if (fitV.z >= 1) return null;
    const px = (fitV.x * 0.5 + 0.5) * w;
    const py = (-fitV.y * 0.5 + 0.5) * h;
    l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
  }
  return { l, r, t, b };
}

/** Project every hull point for a framing (tests + debugging). */
export function projectPlayHull(f: Framing, w: number, h: number, hull: Hull = DEFAULT_HULL): { x: number; y: number }[] {
  fitCam.aspect = w / Math.max(1, h);
  fitCam.fov = BASE_FOV;
  fitCam.updateProjectionMatrix();
  placeCamera(fitCam, f.focusX, f.focusZ, f.yaw, f.distance);
  return hull.map(([x, z]) => {
    fitV.set(x, 0, z).project(fitCam);
    return { x: (fitV.x * 0.5 + 0.5) * w, y: (-fitV.y * 0.5 + 0.5) * h };
  });
}

/**
 * Solve the default framing: bisection on distance; at each distance the focus is shifted (a few fixed-point
 * iterations) so the corner bbox is centred in the unobstructed rect.
 */
export function fitFraming(w: number, h: number, ins: Insets, portrait: boolean, hull: Hull = DEFAULT_HULL): Framing {
  w = Math.max(1, w); h = Math.max(1, h);
  const yaw = portrait ? PORTRAIT_YAW : 0;
  // unobstructed rect; never let insets eat more than 70 % of an axis
  const il = Math.max(0, ins.left), ir = Math.max(0, ins.right), it = Math.max(0, ins.top), ib = Math.max(0, ins.bottom);
  const kx = il + ir > w * 0.7 ? (w * 0.7) / (il + ir) : 1;
  const ky = it + ib > h * 0.7 ? (h * 0.7) / (it + ib) : 1;
  const rl = il * kx, rr = w - ir * kx, rt = it * ky, rb = h - ib * ky;
  const margin = Math.min(rr - rl, rb - rt) * 0.02;
  const rcx = (rl + rr) / 2, rcy = (rt + rb) / 2;
  fitCam.aspect = w / h;
  fitCam.fov = BASE_FOV;
  fitCam.updateProjectionMatrix();
  const playBox = playBoxOf({ cameraHull: hull });
  const cx0 = (playBox.minX + playBox.maxX) / 2;
  const cz0 = 0;
  // camera-right / camera-down (toward the camera) ground axes for this yaw
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const dx = Math.sin(yaw), dz = Math.cos(yaw);

  const solve = (dist: number): { fits: boolean; fx: number; fz: number } => {
    let fx = cx0, fz = cz0;
    let box = null as ReturnType<typeof cornerBox>;
    for (let i = 0; i < 6; i++) {
      placeCamera(fitCam, fx, fz, yaw, dist);
      box = cornerBox(fitCam, w, h, hull);
      if (!box) return { fits: false, fx, fz };
      const ex = (box.l + box.r) / 2 - rcx;
      const ey = (box.t + box.b) / 2 - rcy;
      if (Math.abs(ex) < 0.5 && Math.abs(ey) < 0.5) break;
      // approx world units per pixel at the focus
      const upp = (2 * Math.tan(THREE.MathUtils.degToRad(BASE_FOV) / 2) * dist) / h;
      fx += (ex * rx + (ey * dx) / Math.sin(PITCH)) * upp;
      fz += (ex * rz + (ey * dz) / Math.sin(PITCH)) * upp;
    }
    placeCamera(fitCam, fx, fz, yaw, dist);
    box = cornerBox(fitCam, w, h, hull);
    const fits = !!box && box.l >= rl + margin && box.r <= rr - margin && box.t >= rt + margin && box.b <= rb - margin;
    return { fits, fx, fz };
  };

  let lo = MIN_DIST, hi = FIT_MAX_DIST;
  let best = solve(hi);
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    const s = solve(mid);
    if (s.fits) { hi = mid; best = s; } else lo = mid;
  }
  return { yaw, distance: hi, focusX: best.fx, focusZ: best.fz, portrait };
}

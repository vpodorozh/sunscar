// Camera trauma model (DESIGN §10.1). Pure math: no three, no DOM.
// trauma ∈ [0,1], decays linearly; visible shake = trauma²; offsets come from smooth value noise.

export const SHAKE = {
  decay: 1.2, // trauma per second
  freq: 22, // noise samples per second
  maxYaw: (1.2 * Math.PI) / 180,
  maxPitch: (1.2 * Math.PI) / 180,
  maxRoll: (2.0 * Math.PI) / 180,
  maxTrans: 0.8,
  attenRange: 140,
  attenMin: 0.35,
} as const;

export interface ShakeOffsets { yaw: number; pitch: number; roll: number; x: number; y: number; z: number }

/** Distance attenuation: × clamp(1 - dist/140, 0.35, 1). */
export function attenuate(amount: number, dist: number): number {
  const k = Math.min(1, Math.max(SHAKE.attenMin, 1 - dist / SHAKE.attenRange));
  return amount * k;
}

function hash(seed: number, i: number): number {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(seed + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return ((h >>> 0) / 4294967296) * 2 - 1; // [-1, 1)
}

/** Smooth 1D value noise in [-1, 1]; `t` in samples. */
export function valueNoise(seed: number, t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(seed, i);
  const b = hash(seed, i + 1);
  return a + (b - a) * u;
}

export class Trauma {
  trauma = 0;
  /** user fx scale (0 disables). */
  scale = 1;

  /** Add trauma (clamped to 1). Optional distance from the camera focus attenuates it. */
  add(amount: number, dist = 0): void {
    if (amount <= 0) return;
    this.trauma = Math.min(1, this.trauma + attenuate(amount, dist));
  }

  update(dt: number): void {
    this.trauma = Math.max(0, this.trauma - SHAKE.decay * dt);
  }

  get shake(): number {
    return this.trauma * this.trauma;
  }

  /** Offsets at time `time` (seconds). Zero trauma → all zeros. */
  sample(time: number, out: ShakeOffsets = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 }): ShakeOffsets {
    const s = this.shake * this.scale;
    const t = time * SHAKE.freq;
    out.yaw = s === 0 ? 0 : SHAKE.maxYaw * s * valueNoise(11, t);
    out.pitch = s === 0 ? 0 : SHAKE.maxPitch * s * valueNoise(23, t);
    out.roll = s === 0 ? 0 : SHAKE.maxRoll * s * valueNoise(37, t);
    out.x = s === 0 ? 0 : SHAKE.maxTrans * s * valueNoise(41, t);
    out.y = s === 0 ? 0 : SHAKE.maxTrans * s * valueNoise(53, t);
    out.z = s === 0 ? 0 : SHAKE.maxTrans * s * valueNoise(67, t);
    return out;
  }
}

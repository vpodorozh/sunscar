// Seeded RNG (mulberry32). The only source of randomness in the sim.

export interface RngHolder { rngState: number }

/** One mulberry32 step over holder.rngState, returns [0,1). */
export function rand(s: RngHolder): number {
  let t = (s.rngState = (s.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(s: RngHolder, a: number, b: number): number {
  return a + (b - a) * rand(s);
}

/** Integer in [a, b] inclusive. */
export function randInt(s: RngHolder, a: number, b: number): number {
  return a + Math.floor(rand(s) * (b - a + 1));
}

/** Standalone generator for places that must not consume game-state randomness. */
export function mulberry32(seed: number): () => number {
  const h: RngHolder = { rngState: seed | 0 };
  return () => rand(h);
}

/** Mix a seed with an integer key into a new 32-bit seed. */
export function mixSeed(seed: number, key: number): number {
  let h = (seed ^ Math.imul(key + 0x9e3779b9, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) | 0;
}

// Music theory helpers for the synthesised soundtrack (pure, no WebAudio).

/** Scale intervals in semitones from the tonic. */
export const MODES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  hijaz: [0, 1, 4, 5, 7, 8, 10], // Phrygian dominant
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
} as const satisfies Record<string, readonly number[]>;

export type ModeName = keyof typeof MODES;

/** MIDI note of scale degree `deg` (any integer, wraps by octaves) above `root`. */
export function degree(mode: readonly number[], root: number, deg: number): number {
  const n = mode.length;
  const oct = Math.floor(deg / n);
  const i = ((deg % n) + n) % n;
  return root + oct * 12 + mode[i];
}

/** Triad stacked in thirds on scale degree `deg`. */
export function triad(mode: readonly number[], root: number, deg: number): [number, number, number] {
  return [degree(mode, root, deg), degree(mode, root, deg + 2), degree(mode, root, deg + 4)];
}

/** Fold every note into [lo, lo + 12) so chord changes voice-lead instead of jumping. */
export function voiceInto(notes: readonly number[], lo: number): number[] {
  return notes.map((m) => lo + ((((m - lo) % 12) + 12) % 12)).sort((a, b) => a - b);
}

export const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Parse a velocity row: '1'..'9' => 0.11..1, anything else => rest (0). */
export function vel(row: string): number[] {
  return [...row].map((c) => (c >= '1' && c <= '9' ? (c.charCodeAt(0) - 48) / 9 : 0));
}

/** Parse a degree row: '0'..'9' => offset, 'a'..'c' => -1..-3, anything else => rest (null). */
export function degs(row: string): (number | null)[] {
  return [...row].map((c) => {
    if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
    if (c >= 'a' && c <= 'c') return -(c.charCodeAt(0) - 96);
    return null;
  });
}

/** Small deterministic PRNG (mulberry32) so the music is reproducible in tests and offline renders. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

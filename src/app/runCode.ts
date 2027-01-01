// Run code for `?c=` share links (PHASE2 §D.2). Pure: no DOM. Bytes, version 1:
//   [1][mapIdx][len << 2 | diff][mutatorMask u16 LE][seed u32 LE][target u32 LE]?   → base64url (12 or 18 chars)
// Version 2 (P4-F, generated maps only): version 1 plus [mapSeed u32 LE] after the seed (18 or 23 chars).
// Indices and mask bits follow the append-only lists in sim/ids.ts.
import { DIFFICULTY_IDS, LENGTH_IDS, MAP_IDS, MUTATOR_IDS, type DifficultyId, type LengthId, type MapId, type MutatorId } from '../sim/ids';
import { genSeedOf, isMapRegistered } from '../sim/map';

export interface RunSpec {
  map: MapId;
  length: LengthId;
  difficulty: DifficultyId;
  mutators: MutatorId[];
  /** Signed 32-bit, as stored in GameState.seed. */
  seed: number;
  /** Score to beat. */
  target?: number;
  /** Generator seed of a `map: 'gen'` run (uint32; P4-F). Only present on 'gen'. */
  mapSeed?: number;
}

const VERSION = 1;
const VERSION_GEN = 2;
const SHORT = 9;
const LONG = 13;
/** Version-2 extra bytes (mapSeed u32). */
const GEN_EXTRA = 4;
const U32_MAX = 0xffffffff;

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function encode(spec: RunSpec): string {
  const gen = spec.map === 'gen';
  const extra = gen ? GEN_EXTRA : 0;
  const bytes = new Uint8Array((spec.target === undefined ? SHORT : LONG) + extra);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, gen ? VERSION_GEN : VERSION);
  view.setUint8(1, MAP_IDS.indexOf(spec.map));
  view.setUint8(2, (LENGTH_IDS.indexOf(spec.length) << 2) | DIFFICULTY_IDS.indexOf(spec.difficulty));
  let mask = 0;
  for (const m of spec.mutators) mask |= 1 << MUTATOR_IDS.indexOf(m);
  view.setUint16(3, mask, true);
  view.setUint32(5, spec.seed >>> 0, true);
  if (gen) view.setUint32(SHORT, genSeedOf(spec.mapSeed), true);
  if (spec.target !== undefined) view.setUint32(9 + extra, Math.min(U32_MAX, Math.max(0, Math.round(spec.target))), true);
  return toBase64Url(bytes);
}

/** null on anything that is not exactly a code this build can play. */
export function decode(code: string): RunSpec | null {
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return null;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  if (toBase64Url(bytes) !== code) return null; // non-canonical padding bits
  const view = new DataView(bytes.buffer);
  const version = bytes.length > 0 ? view.getUint8(0) : 0;
  const extra = version === VERSION_GEN ? GEN_EXTRA : 0;
  if (version !== VERSION && version !== VERSION_GEN) return null;
  if (bytes.length !== SHORT + extra && bytes.length !== LONG + extra) return null;
  const map = MAP_IDS[view.getUint8(1)];
  const length = LENGTH_IDS[view.getUint8(2) >> 2];
  const difficulty = DIFFICULTY_IDS[view.getUint8(2) & 3];
  const mask = view.getUint16(3, true);
  if (!map || !isMapRegistered(map) || !length || !difficulty || mask >> MUTATOR_IDS.length !== 0) return null;
  if ((map === 'gen') !== (version === VERSION_GEN)) return null; // a generated map always travels with its seed
  const spec: RunSpec = {
    map, length, difficulty,
    mutators: MUTATOR_IDS.filter((_, i) => mask & (1 << i)),
    seed: view.getUint32(5, true) | 0,
  };
  if (extra) spec.mapSeed = view.getUint32(SHORT, true);
  if (bytes.length === LONG + extra) spec.target = view.getUint32(9 + extra, true);
  return spec;
}

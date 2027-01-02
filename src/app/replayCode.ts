// Replay link codec (PHASE4 §P4-C): Replay ⇄ bytes ⇄ deflate-raw ⇄ base64url, carried as `#r=<code>`.
//
// Payload (before compression), all integers unsigned LEB128 varints unless noted:
//   format(=1) · simVersion · map · length<<2|difficulty · mutatorMask · perkMask
//   · flags(bit0 opening, bit1 daily, bit2 mapSeed, bit3 operation, bit4 rule, bit5 mission)
//   · [daily] · [mapSeed u32 LE] · [operation] · [rule index u8] · [mission: MISSION_IDS index, varint]
//   · seed (u32 LE) · claim.tick · claim.score · claim.rngState (u32 LE) · n
//   · n opcodes (1 byte each) · n tick deltas · per-command arguments in order
// Versioning: the opcode table is append-only. MAPS2 appended 'mapAction' (opcode 14, argument: id as one byte, 0–15);
// Fortress Works appended 'forge' (15), 'fortify' (16, argument: FORT_TRACK_CODES index as one byte) and 'fireFlash' (17).
// A link containing a newer opcode decodes to null on older builds (unknown opcode); older links are unchanged.
// CAMPAIGN §4.5 added flag bit 5 (older builds reject the flag, so a mission link reads as invalid there). A mission
// link must carry exactly missionConfig(mission) in the other fields; validateReplay (sim/replay.validateConfig)
// rejects anything else.
// Arguments: ids / pads / codes as varints; fire and orbital targets as zigzag deltas from the previous target, in
// XZ_QUANTUM units (int16 range). Columns compress far better than interleaved records; cannon shots dominate.
// The link text is `<kind><base64url>`: kind 'D' = deflate-raw, 'R' = raw bytes (decode only; encoders without
// CompressionStream fall back to the plain ?c= link).
//
// SECURITY: a `#r=` hash is untrusted. decodeReplay bounds the text length, the decompressed size (streamed, aborted
// past MAX_RAW_BYTES: no decompression bombs), the command count, every varint's width and value, rejects trailing
// bytes, and finishes with sim/replay.validateReplay. It never throws; it returns null.
import { OP_RULE_IDS } from '../sim/data/operations';
import { DIFFICULTY_IDS, LENGTH_IDS, MAP_IDS, MISSION_IDS, MUTATOR_IDS, PERK_IDS } from '../sim/ids';
import { dailyConfig, dayIndex, dayOfIndex, todayUTC, weekIndexOfDay, weekOfIndex, weeklyOperation } from './rotation';
import {
  BOON_CODES, COMMAND_CODES, FORT_TRACK_CODES, MAX_COMMANDS, MODE_CODES, TURRET_CODES, validateReplay, type Command, type LoggedCommand, type Replay, type ReplayConfig,
} from '../sim/replay';

/** Longest share link that carries a replay; longer runs share the plain `?c=` link. */
export const REPLAY_CAP = 2000;
/** Longest `#r=` text accepted on decode (links we make are ≤ REPLAY_CAP in total). */
export const MAX_CODE_CHARS = 4096;
/** Decompressed payload cap (MAX_COMMANDS × a generous per-command size). */
export const MAX_RAW_BYTES = 256 * 1024;
const FORMAT = 1;

// ---------- bytes ----------

class Writer {
  private buf = new Uint8Array(256);
  private n = 0;
  private ensure(k: number): void {
    if (this.n + k <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    next.set(this.buf.subarray(0, this.n));
    this.buf = next;
  }
  u8(v: number): void { this.ensure(1); this.buf[this.n++] = v & 0xff; }
  u32(v: number): void { for (let i = 0; i < 4; i++) this.u8((v >>> (8 * i)) & 0xff); }
  varint(v: number): void {
    let x = v >>> 0;
    while (x >= 0x80) { this.u8((x & 0x7f) | 0x80); x >>>= 7; }
    this.u8(x);
  }
  zigzag(v: number): void { this.varint(((v << 1) ^ (v >> 31)) >>> 0); }
  bytes(): Uint8Array { return this.buf.slice(0, this.n); }
}

class Reader {
  private i = 0;
  constructor(private readonly b: Uint8Array) {}
  get done(): boolean { return this.i === this.b.length; }
  u8(): number {
    if (this.i >= this.b.length) throw new RangeError('eof');
    return this.b[this.i++]!;
  }
  u32(): number { let v = 0; for (let k = 0; k < 4; k++) v |= this.u8() << (8 * k); return v >>> 0; }
  /** Unsigned varint of at most 5 bytes (32 bits); rejects overlong values. */
  varint(max = 0xffffffff): number {
    let v = 0;
    for (let k = 0; k < 5; k++) {
      const byte = this.u8();
      v += (byte & 0x7f) * 2 ** (7 * k);
      if (!(byte & 0x80)) {
        if (v > max) throw new RangeError('range');
        return v;
      }
    }
    throw new RangeError('varint');
  }
  zigzag(): number { const u = this.varint(); return (u >>> 1) ^ -(u & 1); }
}

const mask = (list: readonly string[], ids: readonly string[] | undefined): number => {
  let m = 0;
  for (const id of ids ?? []) m |= 1 << list.indexOf(id);
  return m >>> 0;
};
const unmask = <T extends string>(list: readonly T[], m: number): T[] | null =>
  m >>> list.length !== 0 ? null : list.filter((_, i) => m & (1 << i));

/** Replay → payload bytes (uncompressed). */
export function packReplay(r: Replay): Uint8Array {
  const w = new Writer();
  const c = r.config;
  w.u8(FORMAT);
  w.varint(r.simVersion);
  w.u8(c.map === undefined ? 0xff : MAP_IDS.indexOf(c.map));
  w.u8(((c.length === undefined ? 3 : LENGTH_IDS.indexOf(c.length)) << 2) | (c.difficulty === undefined ? 3 : DIFFICULTY_IDS.indexOf(c.difficulty)));
  w.varint(c.mutators === undefined ? 0xffffffff : mask(MUTATOR_IDS, c.mutators));
  w.varint(c.perks === undefined ? 0xffffffff : mask(PERK_IDS, c.perks));
  w.u8((c.opening ? 1 : 0) | (c.daily !== undefined ? 2 : 0) | (c.mapSeed !== undefined ? 4 : 0)
    | (c.operation !== undefined ? 8 : 0) | (c.rule !== undefined ? 16 : 0) | (c.mission !== undefined ? 32 : 0));
  if (c.daily !== undefined) w.varint(c.daily);
  if (c.mapSeed !== undefined) w.u32(c.mapSeed); // P4-F: generated map seed (flag 4; older links never set it)
  if (c.operation !== undefined) w.varint(c.operation); // P4-D: operation week index (flag 8)
  if (c.rule !== undefined) w.u8(OP_RULE_IDS.indexOf(c.rule)); // P4-D: operation rule (flag 16)
  if (c.mission !== undefined) w.varint(MISSION_IDS.indexOf(c.mission)); // CAMPAIGN: mission index (flag 32)
  w.u32(c.seed);
  w.varint(r.claim.tick);
  w.varint(r.claim.score);
  w.u32(r.claim.rngState);
  w.varint(r.log.length);
  for (const e of r.log) w.u8(COMMAND_CODES.indexOf(e.cmd.c));
  let prev = 0;
  for (const e of r.log) { w.varint(e.tick - prev); prev = e.tick; }
  let px = 0;
  let pz = 0;
  for (const { cmd } of r.log) {
    switch (cmd.c) {
      case 'placeTurret': w.varint(cmd.pad); w.u8(TURRET_CODES.indexOf(cmd.type)); break;
      case 'upgradeTurret': case 'sellTurret': case 'cycleTargetMode': w.varint(cmd.id); break;
      case 'chooseBranch': w.varint(cmd.id); w.u8(cmd.b === 'A' ? 0 : 1); break;
      case 'setTargetMode': w.varint(cmd.id); w.u8(MODE_CODES.indexOf(cmd.mode)); break;
      case 'fireCannon': case 'castOrbital': w.zigzag(cmd.x - px); w.zigzag(cmd.z - pz); px = cmd.x; pz = cmd.z; break;
      case 'chooseBoon': w.varint(BOON_CODES.indexOf(cmd.id)); break;
      case 'mapAction': w.u8(cmd.id); break; // MAPS2 (opcode 14; older decoders reject the opcode)
      case 'fortify': w.u8(FORT_TRACK_CODES.indexOf(cmd.track)); break; // fort:
      default: break;
    }
  }
  return w.bytes();
}

/** Payload bytes → validated Replay, or null. Never throws. */
export function unpackReplay(bytes: Uint8Array): Replay | null {
  try {
    const rd = new Reader(bytes);
    if (rd.u8() !== FORMAT) return null;
    const simVersion = rd.varint(65535);
    const config: Record<string, unknown> = {};
    const mapIdx = rd.u8();
    if (mapIdx !== 0xff) { const m = MAP_IDS[mapIdx]; if (!m) return null; config.map = m; }
    const ld = rd.u8();
    if (ld >> 4) return null;
    if ((ld >> 2) !== 3) { const l = LENGTH_IDS[ld >> 2]; if (!l) return null; config.length = l; }
    if ((ld & 3) !== 3) { const d = DIFFICULTY_IDS[ld & 3]; if (!d) return null; config.difficulty = d; }
    const mut = rd.varint();
    if (mut !== 0xffffffff) { const l = unmask(MUTATOR_IDS, mut); if (!l) return null; config.mutators = l; }
    const perks = rd.varint();
    if (perks !== 0xffffffff) { const l = unmask(PERK_IDS, perks); if (!l) return null; config.perks = l; }
    const flags = rd.u8();
    if (flags & ~63) return null;
    if (flags & 1) config.opening = 'firstRun';
    if (flags & 2) config.daily = rd.varint(100_000);
    if (flags & 4) { config.mapSeed = rd.u32() >>> 0; if (config.map !== 'gen') return null; }
    if (flags & 8) config.operation = rd.varint(100_000);
    if (flags & 16) { const r = OP_RULE_IDS[rd.u8()]; if (!r) return null; config.rule = r; }
    if (flags & 32) { const m = MISSION_IDS[rd.varint(255)]; if (!m) return null; config.mission = m; } // CAMPAIGN
    config.seed = rd.u32() | 0;
    const claim = { tick: rd.varint(), score: rd.varint(), rngState: rd.u32() | 0 };
    const n = rd.varint(MAX_COMMANDS);
    const ops: number[] = [];
    for (let i = 0; i < n; i++) {
      const op = rd.u8();
      if (op >= COMMAND_CODES.length) return null;
      ops.push(op);
    }
    const ticks: number[] = [];
    let t = 0;
    for (let i = 0; i < n; i++) { t += rd.varint(); if (t > claim.tick) return null; ticks.push(t); }
    const log: LoggedCommand[] = [];
    let px = 0;
    let pz = 0;
    const idx = <T>(list: readonly T[], i: number): T => { const v = list[i]; if (v === undefined) throw new RangeError('code'); return v; };
    for (let i = 0; i < n; i++) {
      const name = COMMAND_CODES[ops[i]!]!;
      let cmd: Command;
      switch (name) {
        case 'placeTurret': cmd = { c: name, pad: rd.varint(255), type: idx(TURRET_CODES, rd.u8()) }; break;
        case 'upgradeTurret': case 'sellTurret': case 'cycleTargetMode': cmd = { c: name, id: rd.varint() }; break;
        case 'chooseBranch': { const id = rd.varint(); const b = rd.u8(); if (b > 1) return null; cmd = { c: name, id, b: b ? 'B' : 'A' }; break; }
        case 'setTargetMode': { const id = rd.varint(); cmd = { c: name, id, mode: idx(MODE_CODES, rd.u8()) }; break; }
        case 'fireCannon': case 'castOrbital': px += rd.zigzag(); pz += rd.zigzag(); cmd = { c: name, x: px, z: pz }; break;
        case 'chooseBoon': cmd = { c: name, id: idx(BOON_CODES, rd.varint(255)) }; break;
        case 'mapAction': { const id = rd.u8(); if (id > 15) return null; cmd = { c: name, id }; break; }
        case 'fortify': cmd = { c: name, track: idx(FORT_TRACK_CODES, rd.u8()) }; break; // fort:
        default: cmd = { c: name } as Command; break;
      }
      log.push({ tick: ticks[i]!, cmd });
    }
    if (!rd.done) return null; // trailing bytes
    return validateReplay({ simVersion, config, log, claim }); // ranges, order, ids: the sim-side whitelist
  } catch {
    return null;
  }
}

// ---------- base64url ----------

export function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// ---------- compression ----------

export const canCompress = (): boolean => typeof CompressionStream === 'function';
export const canDecompress = (): boolean => typeof DecompressionStream === 'function';

async function readAll(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { void reader.cancel().catch(() => {}); return null; } // decompression bomb guard
      parts.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

type Pair = ReadableWritablePair<Uint8Array, Uint8Array>;

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes); c.close(); } });
}

export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const out = await readAll(streamOf(bytes).pipeThrough(new CompressionStream('deflate-raw') as unknown as Pair), Infinity);
  if (!out) throw new Error('compression failed');
  return out;
}

export async function inflateRaw(bytes: Uint8Array, limit = MAX_RAW_BYTES): Promise<Uint8Array | null> {
  try {
    return await readAll(streamOf(bytes).pipeThrough(new DecompressionStream('deflate-raw') as unknown as Pair), limit);
  } catch {
    return null;
  }
}

// ---------- link text ----------

/** Replay → `#r=` text ('D' + base64url of deflate-raw), or null when this browser cannot compress. */
export async function encodeReplay(r: Replay): Promise<string | null> {
  if (!canCompress()) return null;
  try {
    return `D${toBase64Url(await deflateRaw(packReplay(r)))}`;
  } catch {
    return null;
  }
}

/** Uncompressed variant (tests, and browsers without CompressionStream that still want to decode). */
export function encodeReplayRaw(r: Replay): string {
  return `R${toBase64Url(packReplay(r))}`;
}

export type DecodeFailure = 'too-long' | 'malformed' | 'unsupported' | 'oversize';

/** `#r=` text → validated Replay, or a failure reason. Never throws. */
export async function decodeReplay(text: string): Promise<Replay | DecodeFailure> {
  if (typeof text !== 'string' || text.length < 2) return 'malformed';
  if (text.length > MAX_CODE_CHARS) return 'too-long';
  const kind = text[0];
  const bytes = fromBase64Url(text.slice(1));
  if (!bytes) return 'malformed';
  let raw: Uint8Array | null;
  if (kind === 'R') {
    raw = bytes.length <= MAX_RAW_BYTES ? bytes : null;
  } else if (kind === 'D') {
    if (!canDecompress()) return 'unsupported';
    raw = await inflateRaw(bytes);
  } else return 'malformed';
  if (!raw) return 'oversize';
  return unpackReplay(raw) ?? 'malformed';
}

/** The `r` value of a location hash (`#r=…`), or null. Only this exact shape is read; anything else is ignored. */
export function replayFromHash(hash: string): string | null {
  const m = /^#r=([DR][A-Za-z0-9_-]+)$/.exec(hash);
  return m && m[1]!.length <= MAX_CODE_CHARS ? m[1]! : null;
}

// ---------- daily binding ----------

/**
 * A replay that claims a Daily Strike (`config.daily`) must BE that day's daily: seed, map, length, difficulty and
 * mutators exactly as rotation.dailyConfig(day) derives them, no perks, no first-run opening, and a day no later than
 * today (UTC). Otherwise anyone could label an easier run "DAILY #n". 'none' = not a daily replay.
 */
export type DailyCheck = 'none' | 'ok' | 'mismatch' | 'future';

export function checkDaily(c: ReplayConfig, now: number): DailyCheck {
  if (c.daily === undefined) return 'none';
  if (c.daily > dayIndex(todayUTC(now))) return 'future';
  const want = dailyConfig(dayOfIndex(c.daily));
  const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
    (a ?? []).length === (b ?? []).length && (a ?? []).every((x, i) => x === (b ?? [])[i]);
  const ok = c.seed === want.seed && c.map === want.map && c.mapSeed === want.mapSeed && c.length === want.length && c.difficulty === want.difficulty
    && same(c.mutators, want.mutators) && (c.perks ?? []).length === 0 && c.opening === undefined;
  return ok ? 'ok' : 'mismatch';
}

// ---------- operation binding ----------

/**
 * A replay that claims a Weekly Operation (`config.operation` / `config.rule`) must BE that week's operation: seed,
 * map (and generator seed), length, mutators and rule exactly as rotation.weeklyOperation(week) derives them, the
 * card's difficulty (Veteran or Scorched), no perks, no first-run opening, no daily, and a week no later than the
 * current one (UTC). A rule without an operation is never valid. 'none' = not an operation replay.
 */
export type OperationCheck = 'none' | 'ok' | 'mismatch' | 'future';

export function checkOperation(c: ReplayConfig, now: number): OperationCheck {
  if (c.operation === undefined && c.rule === undefined) return 'none';
  if (c.operation === undefined) return 'mismatch';
  if (c.operation > weekIndexOfDay(todayUTC(now))) return 'future';
  const want = weeklyOperation(weekOfIndex(c.operation));
  const mutators = c.mutators ?? [];
  const ok = want.operation === c.operation && c.seed === want.seed && c.map === want.map && c.mapSeed === want.mapSeed
    && c.length === want.length && c.rule === want.rule
    && mutators.length === want.mutators!.length && mutators.every((m, i) => m === want.mutators![i])
    && (c.difficulty === 'veteran' || c.difficulty === 'scorched')
    && (c.perks ?? []).length === 0 && c.opening === undefined && c.daily === undefined;
  return ok ? 'ok' : 'mismatch';
}

/** FNV-1a of the link text: a stable id for a received replay (Rivals de-duplication). */
export function replayId(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

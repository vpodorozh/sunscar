// Full GameState <-> string (roadmap 1.5 autosave, PHASE1 §A.4 task 2). Pure.
//
// Format: JSON `{"sv":1,"state":{…}}` with `events` emptied. JSON cannot carry Infinity, -Infinity or -0, so those
// become the marker object {"$n":"inf" | "-inf" | "-0"} and come back exactly (a -0 that turned into 0 could flip an
// atan2 and break the round-trip determinism test). NaN means a broken state: serialize throws.
// Nothing in GameState references a module singleton by identity (projectile `stats` and spawner `group` are only
// read), and JSON writes them as plain copies anyway.
import { isMapId, isMissionId } from './ids';
import { getMap } from './map';
import { buildMods, identityMods } from './mods';
import type { GameState, MapDef, Phase } from './types';

export const SERIAL_VERSION = 1;
const MARK = '$n';
const PHASES: readonly Phase[] = ['menu', 'countdown', 'playing', 'won', 'lost'];

function replacer(this: unknown, key: string, v: unknown): unknown {
  if (typeof v !== 'number') return v;
  if (Number.isNaN(v)) throw new Error(`serialize: NaN at '${key}'`);
  if (v === Infinity) return { [MARK]: 'inf' };
  if (v === -Infinity) return { [MARK]: '-inf' };
  if (v === 0 && Object.is(v, -0)) return { [MARK]: '-0' };
  return v;
}

const MARKS: Record<string, number> = { inf: Infinity, '-inf': -Infinity, '-0': -0 };

function reviver(_key: string, v: unknown): unknown {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;
  const o = v as Record<string, unknown>;
  const m = o[MARK];
  if (typeof m === 'string' && m in MARKS && Object.keys(o).length === 1) return MARKS[m];
  return v;
}

/** Serialize the whole state (events dropped). Throws on NaN anywhere in the state. */
export function serialize(s: GameState): string {
  return JSON.stringify({ sv: SERIAL_VERSION, state: { ...s, events: [] } }, replacer);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && !Number.isNaN(v);

const isFin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Array of `n` finite numbers, each inside [lo, hi]. */
const numArr = (v: unknown, n: number, lo: number, hi: number): boolean =>
  Array.isArray(v) && v.length === n && v.every((x) => isFin(x) && x >= lo && x <= hi);
const LANES = ['A', 'B', 'N', 'S'];

/**
 * MAPS2: the mechanic state must match the map's mechanic exactly (kind, array lengths, finite bounded numbers), and
 * be absent on maps without one. A save that fails is rejected whole (it would otherwise reach HUD text).
 */
function isMechShape(m: unknown, def: MapDef['mechanic'], pads: number): boolean {
  if (!def) return m === undefined;
  if (!isObj(m) || m.kind !== def.kind) return false;
  if (m.padDmg !== undefined && !numArr(m.padDmg, pads, 0, 10)) return false;
  if (m.padRange !== undefined && !numArr(m.padRange, pads, 0, 10)) return false;
  if (m.fork !== undefined) {
    const f = m.fork;
    if (!isObj(f) || !isFin(f.d) || !(f.to === null || LANES.includes(f.to as string))) return false;
  }
  switch (def.kind) {
    case 'grove':
      return numArr(m.stage, pads, 0, def.maxStage) && (m.stage as number[]).every(Number.isInteger)
        && numArr(m.owner, pads, -1, 1e9) && isFin(m.cleared);
    case 'flood':
      return [0, 1, 2, 3, 4].includes(m.phase as number) && ['t', 'next', 'front', 'wave', 'swept', 'floodKills', 'floods'].every((k) => isFin(m[k]))
        && numArr(m.under, def.lowPads.length, 0, 1);
    case 'gates':
      return (m.open === 0 || m.open === 1) && isFin(m.cd) && numArr(m.charge, 2, 0, 1) && isFin(m.toggles);
    // CAMPAIGN §4.3: the three reward-map mechanics
    case 'beam':
      return Number.isInteger(m.zone) && (m.zone as number) >= 0 && (m.zone as number) < Math.min(4, def.zones.length)
        && isFin(m.t) && (m.t as number) >= 0 && isFin(m.moves) && (m.moves as number) >= 0 && isFin(m.burned) && (m.burned as number) >= 0;
    case 'vents': {
      const n = def.vents.length;
      return numArr(m.p, n, 0, def.need) && numArr(m.cd, n, 0, 1e9) && numArr(m.idle, n, 0, 1e9)
        && isFin(m.eruptions) && (m.eruptions as number) >= 0 && isFin(m.hit) && (m.hit as number) >= 0;
    }
    case 'veins':
      return numArr(m.left, def.pads.length, 0, def.reserve) && isFin(m.paid) && (m.paid as number) >= 0;
  }
}

const MISSION_NUMS = ['maxLive', 't0', 'bossAt', 'bossT', 'endT'] as const;
/**
 * mission: CAMPAIGN §4.3. config.mission and s.mission come together (same id) or not at all; every field is a finite
 * number (times ≥ -1). A save that fails is rejected whole.
 */
function isMissionShape(m: unknown, id: unknown): boolean {
  if (id === undefined) return m === undefined;
  if (!isMissionId(id) || !isObj(m) || m.id !== id) return false;
  return MISSION_NUMS.every((k) => isFin(m[k]) && (m[k] as number) >= -1);
}

/** Cheap structural sanity check: enough to reject garbage and states from an incompatible build. */
function isStateShape(s: unknown): s is GameState {
  if (!isObj(s)) return false;
  for (const k of ['seed', 'rngState', 'time', 'tick', 'money', 'coreHp', 'wave', 'countdown', 'nextId']) if (!isNum(s[k])) return false;
  for (const k of ['endless', 'storm', 'gameOverEmitted']) if (typeof s[k] !== 'boolean') return false;
  if (!PHASES.includes(s.phase as Phase)) return false;
  for (const k of ['spawners', 'enemies', 'turrets', 'projectiles', 'pads']) if (!Array.isArray(s[k])) return false;
  if (!isObj(s.waveRemaining) || !isObj(s.config) || !isNum(s.config.seed)) return false;
  if (s.config.map !== undefined && !isMapId(s.config.map)) return false;
  if (s.config.mapSeed !== undefined && !(Number.isInteger(s.config.mapSeed) && (s.config.mapSeed as number) >= 0 && (s.config.mapSeed as number) <= 0xffffffff)) return false;
  const map = getMap(s.config.map as GameState['config']['map'], s.config.mapSeed as number | undefined);
  if ((s.pads as unknown[]).length !== map.pads.length) return false;
  if (!isMechShape(s.mech, map.mechanic, map.pads.length)) return false; // MAPS2
  if (!isMissionShape(s.mission, s.config.mission)) return false; // mission:
  const a = s.abilities;
  if (!isObj(a) || !isObj(a.cannon) || !isObj(a.orbital) || !isObj(a.overcharge)) return false;
  if (!isObj(s.combo) || !isNum(s.combo.best) || !isNum(s.combo.count)) return false;
  const st = s.stats;
  if (!isObj(st)) return false;
  for (const k of ['kills', 'leaks', 'spawned', 'damageDealt', 'earned', 'earlyBonus', 'wavesCleared']) if (!isNum(st[k])) return false;
  return true;
}

const FORT_NUMS = ['oasite', 'forged', 'array', 'battery', 'bastion', 'plating', 'charge', 'flashCd', 'flashT', 'flashes'] as const;
/** fort: a plausible FortState (FORTRESS §4.4). */
function isFortShape(f: unknown): boolean {
  if (!isObj(f)) return false;
  for (const k of FORT_NUMS) if (!isNum(f[k]) || !Number.isFinite(f[k])) return false;
  return Array.isArray(f.gunCd) && f.gunCd.length <= 64 && f.gunCd.every((v) => isNum(v) && Number.isFinite(v));
}

/** Parse a serialize() string. Returns null on a version mismatch, garbage or an implausible shape. */
export function deserialize(str: string): GameState | null {
  let doc: unknown;
  try { doc = JSON.parse(str, reviver); } catch { return null; }
  if (!isObj(doc) || doc.sv !== SERIAL_VERSION) return null;
  const s = doc.state;
  if (!isStateShape(s)) return null;
  s.events = [];
  // phase-1 saves (same SERIAL_VERSION) predate RunMods and the wave log: rebuild them from the config
  if (!isObj(s.mods)) s.mods = buildMods(s.config);
  else s.mods = { ...identityMods(), ...s.mods }; // P3-D: pre-Gauntlet saves lack the boon fields (identity values)
  if (s.fort !== undefined && !isFortShape(s.fort)) return null; // fort: no version change (absent = never forged)
  if (!Array.isArray(s.stats.waveLog)) s.stats.waveLog = new Array<number>(Math.max(0, s.wave)).fill(0);
  return s;
}

// URL parameter parsing (PLAN §3.1). Pure: no DOM access.
import { MUTATOR_IDS, isDifficultyId, isLengthId, isMapId, isMissionId, isMutatorId, type DifficultyId, type LengthId, type MapId, type MissionId, type MutatorId } from '../sim/ids';

export interface Params {
  seed: number;
  seedGiven: boolean;
  autostart: boolean;
  speed: number; // 1–16
  wave: number | null; // 1–99
  money: number | null;
  god: boolean;
  mute: boolean;
  nofx: boolean;
  autoplay: boolean;
  debug: boolean;
  /** Forced quality tier (`?q=desktop|high|low`), null = auto-detect. */
  quality: QualityOverride | null;
  /** Force the touch input path (`?touch=1`). */
  touch: boolean;
  /** Test mode (`?test`): installs the `window.__game` write methods (as does `?debug`). */
  test: boolean;
  /** `?stats`: show the local telemetry overlay. */
  stats: boolean;
  /** `?allturrets` (P3-0, layout tests): the build bar shows every turret id, reserved stubs included. */
  allturrets: boolean;
  // ── phase 2 (P2-A parses; consumers: P2-B runConfig, P2-D daily/challenge). null / [] = not given or invalid ──
  /** `?map=scar` — any id in MAP_IDS (registration is checked by the consumer). */
  map: MapId | null;
  /** `?len=skirmish|siege`. */
  length: LengthId | null;
  /** `?diff=recruit|veteran|scorched`. */
  difficulty: DifficultyId | null;
  /** `?mut=swarm,glass` — known ids only, de-duplicated, in MUTATOR_IDS order. */
  mutators: MutatorId[];
  /** `?daily=YYYY-MM-DD` — a syntactically valid calendar date (UTC), else null. */
  daily: string | null;
  /** `?c=<run code>` — raw base64url string (decoded by P2-D runCode.ts), else null. */
  code: string | null;
  /** P4-F `?mapseed=<uint32>` — generator seed for `?map=gen` (absent / invalid = a random validated seed). */
  mapSeed?: number | null;
  /** ST-0 `?deck`: take the Steam Deck code path in a browser (tests; STEAM.md §5). */
  deck: boolean;
  /** CAMPAIGN §5.3 `?mission=m01`: that mission goes into the 'challenge' layer (links, tests). null = absent / invalid. */
  mission: MissionId | null;
}

export type QualityOverride = 'desktop' | 'mobile-high' | 'mobile-low';

function quality(q: URLSearchParams): QualityOverride | null {
  const v = (q.get('q') ?? '').trim().toLowerCase();
  if (v === 'desktop') return 'desktop';
  if (v === 'high' || v === 'mobile-high') return 'mobile-high';
  if (v === 'low' || v === 'mobile-low') return 'mobile-low';
  return null;
}

function flag(q: URLSearchParams, name: string): boolean {
  if (!q.has(name)) return false;
  const v = (q.get(name) ?? '').toLowerCase();
  return v !== '0' && v !== 'false' && v !== 'no' && v !== 'off';
}

function int(q: URLSearchParams, name: string): number | null {
  const raw = q.get(name);
  if (raw === null || raw.trim() === '') return null;
  if (!/^-?\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) ? n : null;
}

function lower(q: URLSearchParams, name: string): string | null {
  const v = q.get(name);
  return v === null ? null : v.trim().toLowerCase();
}

function mutatorList(q: URLSearchParams): MutatorId[] {
  const raw = lower(q, 'mut');
  if (!raw) return [];
  const set = new Set(raw.split(',').map((x) => x.trim()).filter(isMutatorId));
  return MUTATOR_IDS.filter((id) => set.has(id));
}

/** `YYYY-MM-DD` that names a real calendar day (leap years included); pure integer check, no Date. */
export function validDay(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
  return d <= days ? v : null;
}

function runCode(q: URLSearchParams): string | null {
  const v = (q.get('c') ?? '').trim();
  return /^[A-Za-z0-9_-]{4,64}$/.test(v) ? v : null;
}

export function randomSeed(): number {
  return (Math.random() * 0x100000000) >>> 0;
}

/** Parse a location.search string. `fallbackSeed` supplies the default seed (random by default). */
export function parseParams(search: string, fallbackSeed: () => number = randomSeed): Params {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const seed = int(q, 'seed');
  const speed = int(q, 'speed');
  const wave = int(q, 'wave');
  const money = int(q, 'money');
  return {
    seed: seed !== null ? seed | 0 : fallbackSeed() | 0,
    seedGiven: seed !== null,
    autostart: flag(q, 'autostart'),
    speed: speed !== null ? Math.min(16, Math.max(1, speed)) : 1,
    wave: wave !== null ? Math.min(99, Math.max(1, wave)) : null,
    money: money !== null && money >= 0 ? money : null,
    god: flag(q, 'god'),
    mute: flag(q, 'mute'),
    nofx: flag(q, 'nofx'),
    autoplay: flag(q, 'autoplay'),
    debug: flag(q, 'debug'),
    quality: quality(q),
    touch: flag(q, 'touch'),
    test: flag(q, 'test'),
    stats: flag(q, 'stats'),
    allturrets: flag(q, 'allturrets'),
    map: ((v) => (isMapId(v) ? v : null))(lower(q, 'map')),
    length: ((v) => (isLengthId(v) ? v : null))(lower(q, 'len')),
    difficulty: ((v) => (isDifficultyId(v) ? v : null))(lower(q, 'diff')),
    mutators: mutatorList(q),
    daily: validDay((q.get('daily') ?? '').trim() || null),
    code: runCode(q),
    mapSeed: ((v) => (v !== null && v >= 0 && v <= 0xffffffff ? v : null))(int(q, 'mapseed')),
    deck: flag(q, 'deck'),
    mission: ((v) => (isMissionId(v) ? v : null))(lower(q, 'mission')),
  };
}

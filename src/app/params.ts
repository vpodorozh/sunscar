// URL parameter parsing (PLAN §3.1). Pure: no DOM access.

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
  };
}

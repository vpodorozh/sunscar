// One theme per map plus the menu (RELEASE_REVIEW_1 S1). Pure data; patterns are compact strings parsed once.
// Rows are one bar long (`steps` 16ths: 16 = 4/4, 14 = 7/8, 12 = 6/8); motifs are two bars, '-' holds the previous note.
import type { MapId } from '../../sim/ids';
import { degs, MODES, type ModeName, vel } from './theory';

export type PadTone = 'saw' | 'square' | 'tri';
export type BassTone = 'saw' | 'square' | 'sine';
export type ArpTone = 'kanun' | 'pluck' | 'bell' | 'glass';
export type LeadTone = 'reed' | 'whistle' | 'brass' | 'oud' | 'flute' | 'ney';
export type Kit = 'war' | 'frame' | 'metal';
export type ThemeId = MapId | 'menu';

interface ThemeSrc {
  bpm: number; steps: number; swing?: number;
  /** MIDI note of the bass tonic */
  root: number; mode: ModeName;
  /** chord per `barsPerChord` bars, as scale degrees (triads in the mode) */
  prog: number[]; barsPerChord: number;
  kick: string; low: string; high: string; bass: string; arp: string;
  motif: string; motifB?: string;
  pad: PadTone; bassTone: BassTone; arpTone: ArpTone; lead: LeadTone; kit: Kit;
  /** octave offsets from the defaults (arp root+36, lead root+36) */
  arpOct?: number; leadOct?: number;
  /** level trim in dB: matches the calm loudness of the themes (tests/e2e/audio-loudness.spec.ts) */
  trim: number;
  /** extra gain in dB at full combat pressure, so a wave is audibly louder than the build phase */
  lift: number;
}

export interface MotifNote { step: number; deg: number; len: number }

export interface Theme {
  id: ThemeId;
  bpm: number; steps: number; swing: number; stepDur: number; barDur: number;
  root: number; mode: readonly number[]; modeName: ModeName;
  prog: readonly number[]; barsPerChord: number;
  kick: readonly number[]; low: readonly number[]; high: readonly number[];
  bass: readonly (number | null)[]; arp: readonly (number | null)[];
  motif: readonly MotifNote[]; motifB: readonly MotifNote[] | null;
  pad: PadTone; bassTone: BassTone; arpTone: ArpTone; lead: LeadTone; kit: Kit;
  arpOct: number; leadOct: number;
  trim: number; lift: number;
}

const SRC: Record<ThemeId, ThemeSrc> = {
  // The Scar: D hijaz, driving war drums, reed lead
  scar: {
    bpm: 104, steps: 16, root: 38, mode: 'hijaz', prog: [0, 1, 3, 6], barsPerChord: 2,
    kick: '9.....6.9..6..5.', low: '....8.......8.6.', high: '..4...4...4.3.45',
    bass: '0..0..0.0..4.0..', arp: '0.1.2.1.3.2.1.2.',
    motif: '4---3-2-1-------2-1-0---a-0-----', motifB: '7---6-4-5---4-3-2-1-2-3-4-------',
    pad: 'saw', bassTone: 'saw', arpTone: 'kanun', lead: 'reed', trim: 2.1, lift: 0.8, kit: 'war',
  },
  // Glasspan: E dorian, bright running glass arpeggio, whistle
  glasspan: {
    bpm: 112, steps: 16, root: 40, mode: 'dorian', prog: [0, 3, 6, 4], barsPerChord: 2,
    kick: '9.......9.....5.', low: '....7.......7...', high: '4242424242424252',
    bass: '0...0.4.0...0.7.', arp: '0123432101234321',
    motif: '7-9-8-7-4-------5-7-6-5-2-------',
    pad: 'tri', bassTone: 'square', arpTone: 'glass', lead: 'whistle', trim: -4.5, lift: 3.5, kit: 'frame',
  },
  // Twin Maw: A aeolian in 7/8, metal percussion, call-and-answer brass
  twinmaw: {
    bpm: 126, steps: 14, root: 33, mode: 'aeolian', prog: [0, 5, 6, 4], barsPerChord: 2,
    kick: '9..6..9..6.9..', low: '...7......7...', high: '5.3.5.35.3.5.4',
    bass: '0.00.0.0.00.4.', arp: '02.13.24.13.0.',
    motif: '0-2-3-4---3-2-0-----........', motifB: '4-5-7-9---7-5-4-----........',
    pad: 'square', bassTone: 'square', arpTone: 'pluck', lead: 'brass', trim: -1.6, lift: 2.8, kit: 'metal',
  },
  // Uncharted (generated maps): F phrygian, sparse and wandering; the map seed rotates the arp and shifts the motif
  gen: {
    bpm: 98, steps: 16, root: 41, mode: 'phrygian', prog: [0, 1, 5, 6], barsPerChord: 2,
    kick: '9.....9...6.....', low: '...6...6...6.6..', high: '2.2.4.2.2.2.4.25',
    bass: '0.....1.0.....a.', arp: '0..2..1..3..2.1.',
    motif: '0-1-0-a-0---3-1-0---------------',
    pad: 'square', bassTone: 'saw', arpTone: 'pluck', lead: 'oud', trim: -1.8, lift: 4, kit: 'frame', leadOct: 0,
  },
  // Mirage Hollow: Eb lydian, floating dotted bell arpeggio
  mirage: {
    bpm: 90, steps: 16, root: 39, mode: 'lydian', prog: [0, 1, 4, 2], barsPerChord: 2,
    kick: '9.......5.......', low: '......6.......6.', high: '..3..3..3..3..33',
    bass: '0.......4...2...', arp: '0..1..2..3..4..5',
    motif: '4-------3-5-----6---5---4-------',
    pad: 'tri', bassTone: 'sine', arpTone: 'bell', lead: 'whistle', trim: -4.4, lift: 3.8, kit: 'frame',
  },
  // Drowned Wadi: C dorian in 6/8, rolling water plucks, flute
  wadi: {
    bpm: 116, steps: 12, root: 36, mode: 'dorian', prog: [0, 3, 1, 6], barsPerChord: 2,
    kick: '9.....7.....', low: '...6.....6..', high: '3.33.33.33.3',
    bass: '0..0.24..4..', arp: '012321012343',
    motif: '4--3-24--5-42-----0-----',
    pad: 'saw', bassTone: 'sine', arpTone: 'pluck', lead: 'flute', trim: 2, lift: 1.2, kit: 'frame',
  },
  // Nightbloom: F# harmonic minor, slow swung night, ney
  nightbloom: {
    bpm: 80, steps: 16, swing: 0.12, root: 42, mode: 'harmonicMinor', prog: [0, 5, 3, 4], barsPerChord: 2,
    kick: '9.......6.......', low: '....5.....5..5..', high: '......3.......43',
    bass: '0.......0...4...', arp: '0...2...1...3.2.',
    motif: '4---6-7---6-4-3-2-------3-2-1-0-',
    pad: 'tri', bassTone: 'sine', arpTone: 'bell', lead: 'ney', trim: -4.7, lift: 3.7, kit: 'frame', leadOct: 0,
  },
  // ---- CAMPAIGN §3.4: P0 placeholders (own root, mode, tempo and motif); packages C / D compose and level them ----
  // Mirror Flats (package C): B mixolydian at high noon. A glittering sixteenth glass arpeggio (light off the mirrors)
  // over a steady frame drum and a sine bass, a bright whistle that climbs and answers itself
  mirror: {
    bpm: 108, steps: 16, root: 35, mode: 'mixolydian', prog: [0, 6, 3, 4], barsPerChord: 2,
    kick: '9.......9...6...', low: '....7.......7..5', high: '3.3.4.3.3.3.4.35',
    bass: '0...0...4...6.4.', arp: '0242134235343524',
    motif: '4---5-4-2-------1-2-4-5-7-------', motifB: '7---9-7-5---4-2-4---2-1-0-------',
    pad: 'tri', bassTone: 'sine', arpTone: 'glass', lead: 'whistle', trim: -4.2, lift: 3.2, kit: 'frame',
  },
  // Emerald Terraces (package C): G lydian in 6/8, warm late afternoon by the springs. Dripping bell arpeggio, a low
  // rolling bass and a breathy flute; the raised fourth keeps it floating
  terraces: {
    bpm: 94, steps: 12, root: 43, mode: 'lydian', prog: [0, 1, 4, 5], barsPerChord: 2,
    kick: '9.....6.....', low: '...5.....5.4', high: '3..3..3..3.3',
    bass: '0..0..4..2..', arp: '024202135313',
    motif: '4--5-64--3-2------------', motifB: '7--6-54--3-4--2-1-0-----',
    pad: 'tri', bassTone: 'sine', arpTone: 'bell', lead: 'flute', trim: -4.5, lift: 3, kit: 'frame', leadOct: -1,
  },
  // Veinfall (package D): C# phrygian in 7/8 at a walking pace, golden-hour canyon: frame drums, low oud answering a
  // plucked kanun that climbs like a seam in the rock
  veinfall: {
    bpm: 112, steps: 14, root: 37, mode: 'phrygian', prog: [0, 6, 5, 1], barsPerChord: 2,
    kick: '9.....6..9....', low: '...6......6.5.', high: '3.3.4.3.3.4.35',
    bass: '0..0..1..0.6..', arp: '0.2.4.2.1.3.5.',
    motif: '4---3-1-0---1-3-4-----......', motifB: '7---6-4-3---4-3-1-0---......',
    pad: 'saw', bassTone: 'sine', arpTone: 'kanun', lead: 'oud', trim: 2.6, lift: 2.4, kit: 'frame', leadOct: 0,
  },
  // Menu: D aeolian main theme, slow, no kick
  menu: {
    bpm: 76, steps: 16, root: 38, mode: 'aeolian', prog: [0, 5, 2, 6], barsPerChord: 2,
    kick: '................', low: '9.......5...5...', high: '................',
    bass: '0.......4.......', arp: '0...1...2...1...',
    motif: '0---2---4-3-2---1---2---a---0---', motifB: '4---5---7-6-4---3---2---1---0---',
    pad: 'saw', bassTone: 'sine', arpTone: 'kanun', lead: 'reed', trim: 0.5, lift: 0, kit: 'war',
  },
};

/** '0'..'9' / 'a'..'c' start a note, '-' holds it, anything else rests. */
export function parseMotif(row: string): MotifNote[] {
  const out: MotifNote[] = [];
  const d = degs(row);
  let cur: MotifNote | null = null;
  [...row].forEach((c, i) => {
    if (c === '-' && cur) { cur.len++; return; }
    cur = null;
    const v = d[i];
    if (v !== null) { cur = { step: i, deg: v, len: 1 }; out.push(cur); }
  });
  return out;
}

function build(id: ThemeId, s: ThemeSrc): Theme {
  const stepDur = 60 / s.bpm / 4;
  return {
    id, bpm: s.bpm, steps: s.steps, swing: s.swing ?? 0, stepDur, barDur: stepDur * s.steps,
    root: s.root, mode: MODES[s.mode], modeName: s.mode, prog: s.prog, barsPerChord: s.barsPerChord,
    kick: vel(s.kick), low: vel(s.low), high: vel(s.high), bass: degs(s.bass), arp: degs(s.arp),
    motif: parseMotif(s.motif), motifB: s.motifB ? parseMotif(s.motifB) : null,
    pad: s.pad, bassTone: s.bassTone, arpTone: s.arpTone, lead: s.lead, kit: s.kit,
    arpOct: s.arpOct ?? 0, leadOct: s.leadOct ?? 0, trim: s.trim, lift: s.lift,
  };
}

/** Raw pattern rows, exported for the pattern-length unit test. */
export const THEME_SRC: Readonly<Record<ThemeId, Readonly<ThemeSrc>>> = SRC;

export const THEMES: Readonly<Record<ThemeId, Theme>> = Object.fromEntries(
  (Object.keys(SRC) as ThemeId[]).map((id) => [id, build(id, SRC[id])]),
) as Record<ThemeId, Theme>;

/** Theme for a run map; unknown ids fall back to The Scar. `seed` (generated maps) varies the arp and motif. */
export function themeFor(map: string | undefined, seed = 0): Theme {
  const t = (map && map in THEMES ? THEMES[map as ThemeId] : THEMES.scar);
  if (t.id !== 'gen' || !seed) return t;
  const rot = seed % t.steps;
  const shift = [0, 1, 2, 4][(seed >>> 4) % 4];
  return {
    ...t,
    arp: t.arp.map((_, i) => t.arp[(i + rot) % t.steps]),
    motif: t.motif.map((n) => ({ ...n, deg: n.deg + shift })),
  };
}

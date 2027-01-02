// MAPS2 mechanic HUD (§2.5, §3.5, §4.6). Pure DOM over a GameState read: the Drowned Wadi flood chip under the wave
// counter ("FLOOD 0:06" amber while warning, "FLOODED 0:21" blue while the bed is under water, hidden when dry) and the
// Nightbloom GATE button in the ability row (arrow = open branch, N / S charge meters, radial cooldown). Mirage
// Hollow has no permanent widget (turret panel row + first-visit hint, features/mech.ts).
import type { GameState, MapDef, MechState } from '../sim/types';
import { el, elHtml, Flag, retrigger, Text } from './dom';
import { actionLabel } from '../app/keys';
import { glyph } from './glyphs';
import { t } from './i18n';
import './css/mech.css';

type FloodDef = Extract<NonNullable<MapDef['mechanic']>, { kind: 'flood' }>;
type FloodSt = Extract<MechState, { kind: 'flood' }>;
type GatesDef = Extract<NonNullable<MapDef['mechanic']>, { kind: 'gates' }>;
type GatesSt = Extract<MechState, { kind: 'gates' }>;

/** m:ss, rounded up. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds until the bed is dry again (phases 2–4), the flood's own clock; the warning's seconds to the surge. */
export function floodClock(def: FloodDef, st: FloodSt): number {
  const speed = (def.bedTo - def.fork) / def.surge;
  switch (st.phase) {
    case 1: return st.t;
    case 2: return Math.max(0, st.front - def.fork) / speed + def.hold + def.drain;
    case 3: return st.t + def.drain;
    case 4: return st.t;
    default: return 0;
  }
}

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L20 13 H15 V21 H9 V13 H4 Z" fill="currentColor"/></svg>';

export class FloodChip {
  readonly root: HTMLElement;
  private readonly txt: Text;
  private readonly on: Flag;
  private readonly warn: Flag;
  constructor(host: HTMLElement, private readonly def: FloodDef) {
    this.root = el('div', { class: 'mech-flood', 'data-testid': 'flood-chip', role: 'status' });
    const label = el('span', { class: 'num' });
    this.root.append(label);
    this.txt = new Text(label);
    this.on = new Flag(this.root, 'on');
    this.warn = new Flag(this.root, 'warn');
    host.append(this.root);
  }
  update(s: GameState): void {
    const st = s.mech as FloodSt | undefined;
    const live = !!st && st.kind === 'flood' && st.phase > 0 && s.phase === 'playing';
    this.on.set(live);
    if (!live) return;
    this.warn.set(st.phase === 1);
    this.txt.set(t(st.phase === 1 ? 'mech.flood.warn' : 'mech.flood.on', { time: clock(floodClock(this.def, st)) }));
  }
  dispose(): void { this.root.remove(); }
}

export class GateButton {
  readonly btn: HTMLButtonElement;
  private readonly sweep: HTMLElement;
  private readonly cdt: Text;
  private readonly ready: Flag;
  private readonly south: Flag;
  private readonly meters: [HTMLElement, HTMLElement];
  private last = -1;
  private lastOpen = -1;
  private readonly m: [number, number] = [-1, -1];
  constructor(host: HTMLElement, before: Element | null, private readonly def: GatesDef, onClick: () => void) {
    this.btn = el('button', { class: 'ab gate', 'data-testid': 'ability-gate', title: t('mech.gate.title', { key: actionLabel('gate') }), 'aria-label': t('mech.gate.title', { key: actionLabel('gate') }) });
    this.sweep = el('span', { class: 'sweep' });
    const cdt = el('span', { class: 'cdt num' });
    const meters = el('span', { class: 'gmeters', 'aria-hidden': 'true' });
    const mk = (label: string) => {
      const m = el('span', { class: 'gm' });
      const fill = el('i');
      m.append(fill, el('b', {}, label));
      meters.append(m);
      return fill;
    };
    this.meters = [mk(t('mech.gate.north').slice(0, 1)), mk(t('mech.gate.south').slice(0, 1))];
    this.btn.append(elHtml('span', { class: 'ico garrow' }, ARROW), meters, this.sweep, cdt, glyph('gate'), el('span', { class: 'nm' }, t('mech.gate')));
    this.btn.addEventListener('click', onClick);
    this.cdt = new Text(cdt);
    this.ready = new Flag(this.btn, 'ready');
    this.south = new Flag(this.btn, 'south');
    host.insertBefore(this.btn, before);
  }
  update(s: GameState): void {
    const st = s.mech as GatesSt | undefined;
    if (!st || st.kind !== 'gates') return;
    const frac = Math.max(0, Math.min(1, st.cd / this.def.cooldown));
    const q = Math.round(frac * 360);
    if (q !== this.last) {
      this.last = q;
      this.sweep.style.background = q > 0 ? `conic-gradient(rgba(8,6,5,0.78) ${q}deg, transparent ${q}deg)` : 'transparent';
      if (q === 0) retrigger(this.btn, 'flashready');
    }
    this.cdt.set(st.cd > 0 ? String(Math.ceil(st.cd)) : '');
    this.ready.set(st.cd <= 0);
    if (st.open !== this.lastOpen) { this.lastOpen = st.open; this.south.set(st.open === 1); this.btn.dataset.open = st.open === 0 ? 'north' : 'south'; }
    for (const b of [0, 1] as const) {
      const v = Math.round(st.charge[b] * 20);
      if (v !== this.m[b]) { this.m[b] = v; this.meters[b].style.transform = `scaleY(${v / 20})`; }
    }
  }
  dispose(): void { this.btn.remove(); }
}

/** Turret panel row for a pad on a mechanic map ('' = none): grove stage, bloom bonus or low ground. */
export function mechPadRow(s: GameState, def: MapDef['mechanic'], padId: number): string {
  const st = s.mech;
  if (!def || !st) return '';
  // numbers only at the sink (the state may come from a save)
  const pct = Math.round(((Number(st.padDmg?.[padId]) || 1) - 1) * 100) || 0;
  if (def.kind === 'grove' && st.kind === 'grove' && def.pads.includes(padId)) {
    return t('mech.grove.row', { stage: Number(st.stage[padId]) || 0, max: def.maxStage, pct });
  }
  if (def.kind === 'gates' && (def.padBranch[padId] ?? -1) >= 0) return t('mech.bloom.row', { pct });
  if (def.kind === 'flood' && def.lowPads.includes(padId)) return t('mech.flood.low');
  // ── CAMPAIGN D: Veinfall vein pads (CAMPAIGN §3.3): reserve left, or spent ──
  if (def.kind === 'veins' && st.kind === 'veins') {
    const i = def.pads.indexOf(padId);
    if (i < 0) return '';
    const left = Math.max(0, Math.round(Number(st.left[i]) || 0));
    return left > 0 ? t('mech.vein.row', { n: left }) : t('mech.vein.dry');
  }
  // ── end CAMPAIGN D ──
  return '';
}

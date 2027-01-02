// Input glyphs (ST-B, STEAM.md §3.3 / D9): `glyphHtml(action)` / `glyph(action)` give a `<kbd data-glyph>` for the
// current input mode: the keyboard key in 'kbm' and 'touch' (CSS hides key hints on touch), an inline SVG of the pad
// control in 'pad' (Xbox letters, or PlayStation shapes when the pad id says so). `refreshGlyphs()` re-renders every
// tagged element in place when the mode or the pad family changes; a `data-glyph-mode` attribute pins one element to
// a mode (the pad legend). Markup is static (constants only), safe for innerHTML.
import type { InputMode } from '../app/inputMode';
import type { PadFamily } from '../app/pad/types';
import { actionLabel, BINDABLE, onKeys, type BindableAction } from '../app/keys';

export type PadGlyph =
  | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'ls' | 'rs' | 'l3' | 'r3' | 'dpad' | 'view' | 'menu';

export type GlyphAction =
  | 'start' | 'next' | 'pause' | 'resume' | 'speed' | 'mute' | 'upgrade' | 'branchA' | 'branchB' | 'sell' | 'target'
  | 'orbital' | 'overcharge' | 'cancel' | 'confirm' | 'fire' | 'pan' | 'rotate' | 'cursor' | 'jump' | 'cards'
  | 'prevCard' | 'nextCard' | 'home' | 'scroll' | 'gate' | 'fort' | 'flash'
  | `build${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}` | `pick${1 | 2 | 3}`;

interface GlyphDef { key: string | null; pad: readonly PadGlyph[] | null }

const FIXED: Record<string, GlyphDef> = {
  start: { key: 'SPACE', pad: ['a'] },
  next: { key: 'SPACE', pad: ['view'] },
  pause: { key: 'P', pad: ['menu'] },
  resume: { key: 'P', pad: ['menu'] },
  speed: { key: 'F', pad: ['r3'] },
  mute: { key: 'M', pad: null },
  upgrade: { key: 'U', pad: ['x'] },
  branchA: { key: 'Z', pad: null },
  branchB: { key: 'C', pad: null },
  sell: { key: 'X', pad: null },
  target: { key: 'T', pad: ['y'] },
  orbital: { key: 'Q', pad: ['x'] },
  overcharge: { key: 'E', pad: ['y'] },
  cancel: { key: 'ESC', pad: ['b'] },
  confirm: { key: 'ENTER', pad: ['a'] },
  fire: { key: 'LMB', pad: ['rt'] },
  pan: { key: 'WASD', pad: ['rs'] },
  rotate: { key: 'RMB', pad: ['lt', 'rs'] },
  cursor: { key: null, pad: ['ls'] },
  jump: { key: null, pad: ['dpad'] },
  cards: { key: '1–8', pad: ['lb', 'rb'] },
  prevCard: { key: null, pad: ['lb'] },
  nextCard: { key: null, pad: ['rb'] },
  home: { key: 'HOME', pad: ['l3'] },
  scroll: { key: null, pad: ['rs'] },
  gate: { key: 'G', pad: ['lt', 'a'] }, // MAPS2: LT + A (LT + X / Y are the fortress chords; A alone on the doors too)
  fort: { key: 'B', pad: ['lt', 'y'] }, // fort: Fortress Works panel
  flash: { key: 'R', pad: ['lt', 'x'] }, // fort: Green Flash
};

/** Glyphs whose keyboard cap is a rebindable action of another name; the others share the action's name. */
const KEY_OF: Partial<Record<GlyphAction, BindableAction>> = { start: 'next', resume: 'pause' };

const panLabel = (): string => (['forward', 'left', 'back', 'right'] as const).map(actionLabel).join('');

export function glyphDef(action: GlyphAction): GlyphDef {
  const pick = /^pick(\d)$/.exec(action);
  if (pick) return { key: pick[1]!, pad: null };
  const d = FIXED[action] ?? { key: null, pad: null };
  const bound = KEY_OF[action] ?? BINDABLE.find((b) => b === action);
  if (bound) return { key: actionLabel(bound), pad: d.pad };
  return action === 'pan' ? { key: panLabel(), pad: d.pad } : d;
}

/** Legend caps (`data-keys="upgrade"`, or the pan / build / pause groups) in the current bindings. */
export function keysText(spec: string): string {
  if (spec === 'pan') return panLabel();
  if (spec === 'build') {
    const six = [1, 2, 3, 4, 5, 6].map((n) => actionLabel(`build${n}` as BindableAction));
    return six.join('') === '123456' ? '1–6' : `${six[0]}…${six[5]}`;
  }
  if (spec === 'pauseEsc') return `${actionLabel('pause')} · ESC`;
  return actionLabel(spec as BindableAction);
}

let mode: InputMode = 'kbm';
let family: PadFamily = 'xbox';

export const glyphMode = (): InputMode => mode;
export const glyphFamily = (): PadFamily => family;

// ---- SVG ----
const XBOX_FACE: Record<'a' | 'b' | 'x' | 'y', string> = { a: '#5fb83a', b: '#e0483d', x: '#3f8ee6', y: '#e8b52e' };
const PS_FACE: Record<'a' | 'b' | 'x' | 'y', string> = { a: '#7ea6ea', b: '#e8606a', x: '#d883d8', y: '#4fc3a1' };
const PS_SHAPE: Record<'a' | 'b' | 'x' | 'y', string> = {
  a: '<path d="M8 8l8 8M16 8l-8 8"/>',
  b: '<circle cx="12" cy="12" r="4.2"/>',
  x: '<rect x="8" y="8" width="8" height="8"/>',
  y: '<path d="M12 7.5l4.8 8.3H7.2z"/>',
};
const label = (s: string, size = 10) =>
  `<text x="12" y="12" dy="0.35em" text-anchor="middle" font-size="${size}" font-weight="800" fill="currentColor">${s}</text>`;
const svg = (name: string, body: string) =>
  `<svg class="pg pg-${name}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export function padSvg(g: PadGlyph, fam: PadFamily = family): string {
  const ps = fam === 'playstation';
  switch (g) {
    case 'a': case 'b': case 'x': case 'y': {
      if (ps) {
        return svg(g, `<circle cx="12" cy="12" r="10.5" fill="#15100c" stroke="${PS_FACE[g]}" stroke-width="1.4"/>`
          + `<g fill="none" stroke="${PS_FACE[g]}" stroke-width="1.8" stroke-linejoin="round">${PS_SHAPE[g]}</g>`);
      }
      return svg(g, `<circle cx="12" cy="12" r="10.5" fill="#15100c" stroke="${XBOX_FACE[g]}" stroke-width="1.4"/>`
        + `<g style="color:${XBOX_FACE[g]}">${label(g.toUpperCase(), 12)}</g>`);
    }
    case 'lb': case 'rb':
      return svg(g, `<rect x="1.5" y="6" width="21" height="12" rx="5" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`
        + label(ps ? (g === 'lb' ? 'L1' : 'R1') : g.toUpperCase()));
    case 'lt': case 'rt':
      // 1.1.0: body widened (x 2–22) so the two-letter label clears the outline at Deck sizes
      return svg(g, `<path d="M2 21V9a6 6 0 0 1 6-6h8a6 6 0 0 1 6 6v12z" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`
        + `<g transform="translate(0 2)">${label(ps ? (g === 'lt' ? 'L2' : 'R2') : g.toUpperCase())}</g>`);
    case 'ls': case 'rs': case 'l3': case 'r3': {
      const click = g === 'l3' || g === 'r3';
      const side = g[0]!.toUpperCase();
      return svg(g, `<circle cx="12" cy="12" r="10.5" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`
        + `<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1" opacity="0.55"/>`
        + label(click ? `${side}3` : `${side}S`));
    }
    case 'dpad':
      return svg(g, `<path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" fill="#15100c" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>`
        + `<path d="M12 4.5l1.6 2.2h-3.2zM12 19.5l1.6-2.2h-3.2zM4.5 12l2.2-1.6v3.2zM19.5 12l-2.2-1.6v3.2z" fill="currentColor"/>`);
    case 'view':
      return svg(g, `<circle cx="12" cy="12" r="10.5" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`
        + `<rect x="6.5" y="7" width="7" height="6" fill="none" stroke="currentColor" stroke-width="1.3"/>`
        + `<rect x="10.5" y="11" width="7" height="6" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`);
    case 'menu':
      return svg(g, `<circle cx="12" cy="12" r="10.5" fill="#15100c" stroke="currentColor" stroke-width="1.3"/>`
        + `<path d="M7 8.5h10M7 12h10M7 15.5h10" stroke="currentColor" stroke-width="1.6"/>`);
  }
}

/** Inner markup and whether the glyph exists in this mode. */
function render(action: GlyphAction, m: InputMode, fam: PadFamily): { html: string; none: boolean } {
  const d = glyphDef(action);
  if (m === 'pad') {
    if (!d.pad) return { html: '', none: true };
    return { html: d.pad.map((g) => padSvg(g, fam)).join(''), none: false };
  }
  if (d.key === null) return { html: '', none: true };
  return { html: d.key, none: false };
}

export interface GlyphOpts { mode?: InputMode; family?: PadFamily; cls?: string; pin?: InputMode }

/** `<kbd class="glyph" data-glyph="…">` markup for templates (turret panel, HUD). */
export function glyphHtml(action: GlyphAction, o: GlyphOpts = {}): string {
  const m = o.pin ?? o.mode ?? mode;
  const r = render(action, m, o.family ?? family);
  const cls = `glyph${r.none ? ' glyph-none' : ''}${o.cls ? ` ${o.cls}` : ''}`;
  return `<kbd class="${cls}" data-glyph="${action}"${o.pin ? ` data-glyph-mode="${o.pin}"` : ''} aria-hidden="true">${r.html}</kbd>`;
}

/** Same as glyphHtml, as an element. */
export function glyph(action: GlyphAction, o: GlyphOpts = {}): HTMLElement {
  const host = document.createElement('span');
  host.innerHTML = glyphHtml(action, o);
  return host.firstElementChild as HTMLElement;
}

/** Turn an existing `<kbd>` into a glyph (keeps the element; used for badges in files ST-B does not own). */
export function tagGlyph(kbd: HTMLElement, action: GlyphAction): void {
  kbd.dataset.glyph = action;
  kbd.classList.add('glyph');
  paint(kbd);
}

function paint(n: HTMLElement): void {
  const action = n.dataset.glyph as GlyphAction | undefined;
  if (!action) return;
  const pinned = n.dataset.glyphMode as InputMode | undefined;
  const r = render(action, pinned ?? mode, family);
  if (n.innerHTML !== r.html) n.innerHTML = r.html;
  n.classList.toggle('glyph-none', r.none);
}

/** Re-render every tagged glyph under `root`. */
export function refreshGlyphs(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-glyph]').forEach(paint);
  root.querySelectorAll<HTMLElement>('[data-keys]').forEach((n) => { n.textContent = keysText(n.dataset.keys!); });
}
onKeys(() => { if (typeof document !== 'undefined') refreshGlyphs(); });

/** The effective input mode changed ('touch' renders like 'kbm'). Re-renders when it matters. */
export function setGlyphMode(m: InputMode): void {
  if (m === mode) return;
  mode = m;
  if (typeof document !== 'undefined') refreshGlyphs();
}

export function setGlyphFamily(f: PadFamily): void {
  if (f === family) return;
  family = f;
  if (typeof document !== 'undefined' && mode === 'pad') refreshGlyphs();
  else if (typeof document !== 'undefined') document.querySelectorAll<HTMLElement>('[data-glyph-mode="pad"]').forEach(paint);
}

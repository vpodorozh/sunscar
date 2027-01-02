// Controls legend shown on the start and pause screens.
// P1-C edits the CONTROLS entries only; P1-B edits the render function (start-screen one-liner).
// ST-B adds the pad legends (glyphs pinned to pad mode); CSS (css/pad.css) shows exactly one legend per input mode.
import { t, type MsgId } from '../i18n';
import { elHtml } from '../dom';
import { glyphHtml, keysText, type GlyphAction } from '../glyphs';
import '../css/coach.css';
import '../css/pad.css';

/** [cap, label]: a cap in `{…}` follows the key bindings (glyphs.ts `keysText`), anything else is literal. */
export const CONTROLS: [string, MsgId][] = [
  ['LMB', 'legend.padFire'], ['{build}', 'legend.build'], ['{upgrade}', 'legend.upgrade'], ['{sell}', 'legend.sell'], ['{target}', 'legend.target'],
  ['{orbital}', 'legend.orbital'], ['{overcharge}', 'legend.overcharge'], ['{next}', 'legend.nextWave'], ['{pan}', 'legend.pan'], ['RMB', 'legend.rotate'],
  ['{speed}', 'legend.speed'], ['{pauseEsc}', 'legend.pause'],
];

const cap = (k: string) => (k.startsWith('{') ? `<kbd data-keys="${k.slice(1, -1)}">${keysText(k.slice(1, -1))}</kbd>` : `<kbd>${k}</kbd>`);

export const TOUCH_LEGEND: MsgId[] = ['legend.tapBuild', 'legend.holdFire', 'legend.camera'];

/** Pad legend (STEAM.md §3.2), Xbox names; the glyph family follows the connected pad. */
export const PAD_CONTROLS: [GlyphAction, MsgId][] = [
  ['cursor', 'pad.legend.cursor'], ['jump', 'pad.legend.jump'], ['confirm', 'pad.legend.select'], ['cancel', 'pad.legend.back'],
  ['cards', 'legend.build'], ['fire', 'legend.fire'], ['orbital', 'legend.orbital'], ['overcharge', 'legend.overcharge'],
  ['next', 'legend.nextWave'], ['pan', 'legend.pan'], ['rotate', 'pad.legend.rotateZoom'], ['speed', 'legend.speed'],
  ['home', 'pad.legend.recenter'], ['pause', 'legend.pause'],
];

function controlRow(): string {
  return CONTROLS.map(([k, v]) => `<span>${cap(k)}${t(v)}</span>`).join('');
}

const padRow = (rows: [GlyphAction, MsgId][]) => rows.map(([g, v]) => `<span>${glyphHtml(g, { pin: 'pad' })}${t(v)}</span>`).join('');

/** Keyboard legend (hidden on touch), touch legend (hidden on mouse) and pad legend (pad mode only), in that order. */
export function legends(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys' }, controlRow()),
    elHtml('div', { class: 'glyphs touch' }, TOUCH_LEGEND.map((id) => `<span>${t(id)}</span>`).join('')),
    elHtml('div', { class: 'pad-legend', 'data-testid': 'legend-pad' }, padRow(PAD_CONTROLS)),
  ];
}

// Start screen: one line only (P1-B). The full legend stays on the pause screen; the rest is learned by playing.
const START_KEYS: [string, MsgId][] = [['LMB', 'legend.fire'], ['{build}', 'legend.build'], ['{next}', 'legend.nextWave'], ['{pause}', 'legend.pause']];
const START_TOUCH: MsgId[] = ['legend.holdFire', 'legend.tapBuild'];
const START_PAD: [GlyphAction, MsgId][] = [['fire', 'legend.fire'], ['cards', 'legend.build'], ['confirm', 'pad.legend.select'], ['pause', 'legend.pause']];

/** Single-line keyboard, touch and pad legends (CSS shows the one for the current input mode), in that order. */
export function legendLine(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys line', 'data-testid': 'legend-line' }, START_KEYS.map(([k, v]) => `<span>${cap(k)}${t(v)}</span>`).join('')),
    elHtml('div', { class: 'glyphs touch line', 'data-testid': 'legend-line-touch' }, START_TOUCH.map((id) => `<span>${t(id)}</span>`).join('')),
    elHtml('div', { class: 'pad-legend line', 'data-testid': 'legend-line-pad' }, padRow(START_PAD)),
  ];
}

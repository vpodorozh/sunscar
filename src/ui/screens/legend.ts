// Controls legend shown on the start and pause screens.
// P1-C edits the CONTROLS entries only; P1-B edits the render function (start-screen one-liner).
import { t, type MsgId } from '../i18n';
import { elHtml } from '../dom';
import '../css/coach.css';

export const CONTROLS: [string, MsgId][] = [
  ['LMB', 'legend.padFire'], ['1–6', 'legend.build'], ['U', 'legend.upgrade'], ['X', 'legend.sell'], ['T', 'legend.target'],
  ['Q', 'legend.orbital'], ['E', 'legend.overcharge'], ['SPACE', 'legend.nextWave'], ['WASD', 'legend.pan'], ['RMB', 'legend.rotate'], ['F', 'legend.speed'], ['P · ESC', 'legend.pause'],
];

export const TOUCH_LEGEND: MsgId[] = ['legend.tapBuild', 'legend.holdFire', 'legend.camera'];

function controlRow(): string {
  return CONTROLS.map(([k, v]) => `<span><kbd>${k}</kbd>${t(v)}</span>`).join('');
}

/** Keyboard legend (hidden on touch) and touch legend (hidden on mouse), in that order. */
export function legends(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys' }, controlRow()),
    elHtml('div', { class: 'glyphs touch' }, TOUCH_LEGEND.map((id) => `<span>${t(id)}</span>`).join('')),
  ];
}

// Start screen: one line only (P1-B). The full legend stays on the pause screen; the rest is learned by playing.
const START_KEYS: [string, MsgId][] = [['LMB', 'legend.fire'], ['1–6', 'legend.build'], ['SPACE', 'legend.nextWave'], ['P', 'legend.pause']];
const START_TOUCH: MsgId[] = ['legend.holdFire', 'legend.tapBuild'];

/** Single-line keyboard legend (hidden on touch) and touch legend (hidden on mouse), in that order. */
export function legendLine(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys line', 'data-testid': 'legend-line' }, START_KEYS.map(([k, v]) => `<span><kbd>${k}</kbd>${t(v)}</span>`).join('')),
    elHtml('div', { class: 'glyphs touch line', 'data-testid': 'legend-line-touch' }, START_TOUCH.map((id) => `<span>${t(id)}</span>`).join('')),
  ];
}

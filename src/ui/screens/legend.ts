// Controls legend shown on the start and pause screens.
// P1-C edits the CONTROLS entries only; P1-B edits the render function (start-screen one-liner).
import { elHtml } from '../dom';
import '../css/coach.css';

export const CONTROLS: [string, string][] = [
  ['LMB', 'pad / fire'], ['1–6', 'build'], ['U', 'upgrade'], ['X', 'sell'], ['T', 'target'],
  ['Q', 'orbital'], ['E', 'overcharge'], ['SPACE', 'next wave'], ['WASD', 'pan'], ['RMB', 'rotate'], ['F', 'speed'], ['P · ESC', 'pause'],
];

export const TOUCH_LEGEND = ['Tap a pad to build', 'Hold ground to fire', 'Drag · pinch · twist camera'];

function controlRow(): string {
  return CONTROLS.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('');
}

/** Keyboard legend (hidden on touch) and touch legend (hidden on mouse), in that order. */
export function legends(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys' }, controlRow()),
    elHtml('div', { class: 'glyphs touch' }, TOUCH_LEGEND.map((t) => `<span>${t}</span>`).join('')),
  ];
}

// Start screen: one line only (P1-B). The full legend stays on the pause screen; the rest is learned by playing.
const START_KEYS: [string, string][] = [['LMB', 'fire'], ['1–6', 'build'], ['SPACE', 'next wave'], ['P', 'pause']];
const START_TOUCH = ['Hold ground to fire', 'Tap a pad to build'];

/** Single-line keyboard legend (hidden on touch) and touch legend (hidden on mouse), in that order. */
export function legendLine(): HTMLElement[] {
  return [
    elHtml('div', { class: 'glyphs keys line', 'data-testid': 'legend-line' }, START_KEYS.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('')),
    elHtml('div', { class: 'glyphs touch line', 'data-testid': 'legend-line-touch' }, START_TOUCH.map((t) => `<span>${t}</span>`).join('')),
  ];
}

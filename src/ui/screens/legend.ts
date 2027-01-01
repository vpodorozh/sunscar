// Controls legend shown on the start and pause screens.
// P1-C edits the CONTROLS entries only; P1-B edits the render function (start-screen one-liner).
import { el } from '../dom';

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
    el('div', { class: 'glyphs keys' }, controlRow()),
    el('div', { class: 'glyphs touch' }, TOUCH_LEGEND.map((t) => `<span>${t}</span>`).join('')),
  ];
}

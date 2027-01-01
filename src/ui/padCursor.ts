// Pad cursor reticle (ST-B, STEAM.md §3.2): a screen-space ring the left stick moves. Locks (orange, larger) when it
// snaps to a pad, dashes while a card is armed, turns into the strike marker during Orbital targeting. Pure view,
// pointer-events none; the pad feature decides position and state. Writes only on change, transforms only.
import { el } from './dom';
import './css/pad.css';

export type PadCursorState = 'free' | 'pad' | 'armed' | 'orbital';

export class PadCursorView {
  readonly root: HTMLElement;
  private shown = false;
  private lastX = NaN;
  private lastY = NaN;
  private lastState: PadCursorState | null = null;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'pad-cursor hidden', 'data-testid': 'pad-cursor', 'aria-hidden': 'true' });
    this.root.append(el('span', { class: 'pc-ring' }), el('span', { class: 'pc-dot' }));
    parent.append(this.root);
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.root.classList.add('hidden');
  }

  show(x: number, y: number, state: PadCursorState): void {
    if (!this.shown) { this.shown = true; this.root.classList.remove('hidden'); }
    if (state !== this.lastState) { this.lastState = state; this.root.dataset.state = state; }
    const rx = Math.round(x), ry = Math.round(y);
    if (rx === this.lastX && ry === this.lastY) return;
    this.lastX = rx; this.lastY = ry;
    this.root.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
  }

  get visible(): boolean { return this.shown; }
}

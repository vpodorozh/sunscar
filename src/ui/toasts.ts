// Unlock toasts (roadmap 2.4): the HUD callout look in a compact block — slams in, holds, slides out. Queued, one
// visible at a time, never focusable, never blocks input (pointer-events: none). Reduced motion: plain fade.
import { t as msg } from './i18n';
import { el } from './dom';
import './css/toasts.css';

export interface ToastSpec {
  /** Micro kicker above the title. */
  kicker: string;
  title: string;
  /** Line under the title. */
  detail?: string;
  /** Right-hand reward, e.g. '+10'. */
  reward?: string;
  /** 1–3 tier pips. */
  tier?: number;
}

/** Time on screen per toast (ms), including the entrance and exit. */
export const TOAST_MS = 2600;
const GAP_MS = 160;

export class Toasts {
  readonly root: HTMLElement;
  private readonly queue: ToastSpec[] = [];
  private busy = false;
  /** Called when a toast appears (sound). */
  onShow: ((t: ToastSpec) => void) | null = null;

  constructor(host: HTMLElement) {
    this.root = el('div', { class: 'toasts', 'aria-live': 'polite', 'aria-atomic': 'true' });
    host.append(this.root);
  }

  push(t: ToastSpec): void {
    this.queue.push(t);
    if (!this.busy) this.next();
  }

  /** Queued + visible. */
  get pending(): number { return this.queue.length + (this.busy ? 1 : 0); }

  private next(): void {
    const t = this.queue.shift();
    if (!t) { this.busy = false; return; }
    this.busy = true;
    const node = el('div', { class: 'toast', 'data-testid': 'toast', 'data-tier': String(t.tier ?? 1) });
    const pips = el('div', { class: 'toast-pips', 'aria-hidden': 'true' });
    for (let i = 0; i < 3; i++) pips.append(el('i', i < (t.tier ?? 1) ? { class: 'on' } : {}));
    const body = el('div', { class: 'toast-body' });
    body.append(el('div', { class: 'micro toast-kicker' }), el('div', { class: 'toast-title' }));
    body.children[0]!.textContent = t.kicker;
    body.children[1]!.textContent = t.title;
    if (t.detail) { const d = el('div', { class: 'toast-detail' }); d.textContent = t.detail; body.append(d); }
    node.append(pips, body);
    if (t.reward) { const r = el('div', { class: 'toast-reward num' }, String(t.reward)); r.append(el('small', {}, msg('cores'))); node.append(r); }
    node.append(el('div', { class: 'toast-shine', 'aria-hidden': 'true' }));
    this.root.append(node);
    this.onShow?.(t);
    setTimeout(() => node.classList.add('out'), TOAST_MS - 320);
    setTimeout(() => { node.remove(); setTimeout(() => this.next(), GAP_MS); }, TOAST_MS);
  }
}

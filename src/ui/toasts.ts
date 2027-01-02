// Unlock toasts (roadmap 2.4): the HUD callout look in a compact block — slams in, holds, slides out. Queued, one
// visible at a time, never focusable, never blocks input (pointer-events: none). Reduced motion: plain fade.
// Toasts are held while a screen (start, pause, result, Arsenal, Rivals, Settings) or the draft is open, so they never
// cover a title or a focused control; whatever piled up meanwhile can be shown as one summary.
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
/** How often a held queue (and a visible toast) checks for open screens. */
const POLL_MS = 100;
const BLOCKERS = ':scope > .screen:not(.hidden), :scope > .draft:not(.hidden)';

export class Toasts {
  readonly root: HTMLElement;
  private readonly queue: ToastSpec[] = [];
  private busy = false;
  /** Called when a toast appears (sound). */
  onShow: ((t: ToastSpec) => void) | null = null;

  /** Folds the toasts that queued up behind a screen into one. */
  summarize: ((list: ToastSpec[]) => ToastSpec) | null = null;
  private held = false;

  constructor(private readonly host: HTMLElement) {
    this.root = el('div', { class: 'toasts', 'aria-live': 'polite', 'aria-atomic': 'true' });
    host.append(this.root);
  }

  push(t: ToastSpec): void {
    this.queue.push(t);
    if (!this.busy) {
      this.busy = true;
      setTimeout(() => this.next(), POLL_MS);
    }
  }

  /** Queued + visible. */
  get pending(): number { return this.queue.length + (this.busy ? 1 : 0); }

  private get blocked(): boolean { return !!this.host.querySelector(BLOCKERS); }

  private next(): void {
    if (!this.queue.length) { this.busy = false; return; }
    this.busy = true;
    // one tick later: feats unlock in the same frame that opens the result screen
    if (this.blocked) { this.held = true; setTimeout(() => this.next(), POLL_MS); return; }
    if (this.held && this.queue.length > 1 && this.summarize) this.queue.splice(0, this.queue.length, this.summarize([...this.queue]));
    this.held = false;
    this.show(this.queue.shift()!);
  }

  private show(t: ToastSpec): void {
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
    let left = TOAST_MS;
    const tick = setInterval(() => {
      // a screen opened over it: take it down and show it again later
      const covered = this.blocked;
      left -= POLL_MS;
      if (!covered && left > 320) return;
      if (!covered && left > 0) { node.classList.add('out'); return; }
      clearInterval(tick);
      node.remove();
      if (covered) { this.queue.unshift(t); this.held = true; }
      setTimeout(() => this.next(), GAP_MS);
    }, POLL_MS);
  }
}

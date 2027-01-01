// Gauntlet boon draft overlay (P3-D): three cards slam in from below, pick one with a single tap or key 1/2/3. No
// reading beyond a name and one line; stack pips show how deep a boon already runs. The game keeps running (slow-mo
// is the feature's job); nothing here pauses or blocks the HUD outside the card row.
import { t, td } from './i18n';
import { BOONS, isBoonId } from '../sim/data/boons';
import { el } from './dom';
import { glyph, type GlyphAction } from './glyphs';
import './css/draft.css';

export interface DraftView { options: readonly string[]; wave: number; stacks: Readonly<Record<string, number>>; bestWave: number | null }

/** Exit animation length (ms); the pick callback fires immediately, the DOM clears after this. */
export const DRAFT_EXIT_MS = 260;

export class DraftOverlay {
  readonly root: HTMLElement;
  private readonly row: HTMLElement;
  private readonly kicker: HTMLElement;
  private readonly best: HTMLElement;
  private key = '';
  private exitTimer: ReturnType<typeof setTimeout> | null = null;
  /** Called with the chosen boon id (tap or key). */
  onPick: ((id: string) => void) | null = null;

  constructor(host: HTMLElement) {
    this.root = el('div', { class: 'draft hidden', 'data-testid': 'draft', role: 'dialog', 'aria-modal': 'false', 'aria-label': t('draft.pick') });
    const head = el('div', { class: 'draft-head' });
    this.kicker = el('span', { class: 'micro draft-kicker' });
    const pick = el('span', { class: 'draft-pick' }, t('draft.pick'));
    this.best = el('span', { class: 'micro draft-best num' });
    head.append(this.kicker, pick, this.best);
    this.row = el('div', { class: 'draft-row' });
    this.root.append(head, this.row);
    host.append(this.root);
  }

  get open(): boolean { return this.key !== ''; }

  /** Show (or keep) the cards for this draft. Re-rendering the same draft is a no-op. */
  show(v: DraftView): void {
    const key = `${v.wave}:${v.options.join(',')}`;
    if (key === this.key) return;
    this.clearExit();
    this.key = key;
    this.kicker.textContent = t('draft.kicker', { n: v.wave });
    this.best.textContent = v.bestWave ? t('draft.best', { n: v.bestWave }) : '';
    this.row.replaceChildren();
    v.options.forEach((id, i) => {
      if (!isBoonId(id)) return;
      const b = BOONS[id];
      const stacks = v.stacks[id] ?? 0;
      const card = el('button', {
        class: 'draft-card', type: 'button', 'data-testid': `draft-card-${i + 1}`, 'data-boon': id, 'data-kind': b.kind,
        style: `--i:${i}`,
      });
      const top = el('span', { class: 'draft-top' });
      top.append(glyph(`pick${i + 1}` as GlyphAction));
      if (b.cap > 1 && b.cap < 99) {
        const pips = el('span', { class: 'draft-pips', 'aria-hidden': 'true' });
        for (let k = 0; k < Math.min(b.cap, 5); k++) pips.append(el('i', k < stacks ? { class: 'on' } : k === stacks ? { class: 'next' } : {}));
        top.append(pips);
      }
      const cash = b.effects.find((e) => e.k === 'money');
      const line = cash && cash.k === 'money' ? t('draft.cash', { n: cash.base + cash.perWave * v.wave }) : td(`boon.${id}.line`, b.line);
      card.append(top, el('span', { class: 'draft-name' }, td(`boon.${id}.name`, b.name)), el('span', { class: 'draft-line' }, line));
      card.addEventListener('pointerdown', (e) => e.stopPropagation());
      card.addEventListener('click', (e) => { e.stopPropagation(); this.pick(i); });
      this.row.append(card);
    });
    this.root.classList.remove('hidden', 'out');
    this.root.removeAttribute('data-picked');
  }

  /** Pick option `index` (0-based) if the draft is open. Returns the picked id. */
  pick(index: number): string | null {
    if (!this.open) return null;
    const card = this.row.children[index] as HTMLElement | undefined;
    const id = card?.dataset.boon;
    if (!card || !id) return null;
    card.classList.add('picked');
    this.root.setAttribute('data-picked', id);
    this.onPick?.(id);
    this.hide();
    return id;
  }

  /** Animate out and clear. */
  hide(): void {
    if (!this.open) return;
    this.key = '';
    this.root.classList.add('out');
    this.clearExit();
    this.exitTimer = setTimeout(() => {
      this.exitTimer = null;
      this.root.classList.add('hidden');
      this.root.classList.remove('out');
      this.row.replaceChildren();
    }, DRAFT_EXIT_MS);
  }

  private clearExit(): void {
    if (this.exitTimer !== null) { clearTimeout(this.exitTimer); this.exitTimer = null; }
  }
}

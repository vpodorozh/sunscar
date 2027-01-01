// Share button (over screen `share` slot) with its feedback and the manual-copy fallback.
import { t } from './i18n';
import { el } from './dom';
import './css/share.css';

export class ShareCard {
  readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;
  private manual: HTMLTextAreaElement | null = null;
  private timer = 0;

  constructor(onShare: () => void) {
    this.root = el('div', { class: 'share' });
    this.button = el('button', { class: 'big alt', 'data-testid': 'share-button', 'aria-live': 'polite' }, t('share.share'));
    this.button.addEventListener('click', onShare);
    this.root.append(this.button);
  }

  showCopied(): void {
    this.button.textContent = t('share.copied');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.button.textContent = t('share.share'); }, 2000);
  }

  /** Last resort: a selected textarea the player can copy from. */
  showManual(text: string): void {
    this.manual ??= el('textarea', { class: 'share-text', 'data-testid': 'share-text', readonly: '', rows: '6', 'aria-label': t('share.manual') });
    this.manual.value = text;
    this.root.append(this.manual);
    this.manual.focus();
    this.manual.select();
  }

  reset(): void {
    window.clearTimeout(this.timer);
    this.button.textContent = t('share.share');
    this.manual?.remove();
  }
}

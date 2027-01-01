// Update and install chips (start screen `footer` slot, P4-B). DOM only: state comes from features/pwa.ts.
import { el } from './dom';
import './css/pwa.css';

export interface PwaView {
  update: boolean;
  install: 'prompt' | 'ios' | null;
}

export interface PwaChipHandlers {
  onUpdate(): void;
  onInstall(): void;
  onDismiss(): void;
}

export class PwaChips {
  readonly root: HTMLElement;
  private readonly update: HTMLButtonElement;
  private readonly install: HTMLElement;
  private readonly installBtn: HTMLButtonElement;
  private last = '';

  constructor(h: PwaChipHandlers) {
    this.root = el('div', { class: 'pwa-chips' });
    this.update = el('button', { class: 'pwa-chip pwa-update hidden', 'data-testid': 'pwa-update' }, 'UPDATE READY — TAP TO RELOAD');
    this.update.addEventListener('click', () => h.onUpdate());
    this.install = el('div', { class: 'pwa-chip pwa-install hidden', 'data-testid': 'pwa-install' });
    this.installBtn = el('button', { class: 'pwa-install-go', 'data-testid': 'pwa-install-go' });
    this.installBtn.addEventListener('click', () => h.onInstall());
    const x = el('button', { class: 'pwa-install-x', 'data-testid': 'pwa-install-dismiss', 'aria-label': 'Dismiss install hint' }, '✕');
    x.addEventListener('click', () => h.onDismiss());
    this.install.append(this.installBtn, x);
    this.root.append(this.update, this.install);
  }

  render(v: PwaView): void {
    const key = `${v.update}|${v.install}`;
    if (key === this.last) return;
    this.last = key;
    this.update.classList.toggle('hidden', !v.update);
    // one chip at a time: an update outranks the install hint
    const install = v.update ? null : v.install;
    this.install.classList.toggle('hidden', install === null);
    this.installBtn.disabled = install !== 'prompt';
    this.installBtn.textContent = install === 'ios' ? 'INSTALL: SHARE → ADD TO HOME SCREEN' : 'INSTALL SUNSCAR — PLAY OFFLINE';
  }
}

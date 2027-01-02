// CONTROLS page of the settings panel (review S7): one row per keyboard action. Activating a row listens for the next
// key; a key already in use is swapped. Escape (or B on the pad) stops listening. The pad layout is fixed.
import { BINDABLE, DEFAULT_KEYS, isReserved, keyLabel, rebind, type BindableAction, type KeyOverrides } from '../app/keys';
import type { Slice } from '../app/profile';
import { t, type MsgId } from './i18n';
import { el } from './dom';

const NAMES: Record<string, MsgId> = {
  forward: 'keys.forward', back: 'keys.back', left: 'keys.left', right: 'keys.right', upgrade: 'keys.upgrade', branchA: 'keys.branchA',
  branchB: 'keys.branchB', sell: 'keys.sell', target: 'keys.target', orbital: 'keys.orbital', overcharge: 'keys.overcharge',
  next: 'keys.next', speed: 'keys.speed', pause: 'keys.pause', mute: 'keys.mute', home: 'keys.home', gate: 'keys.gate',
  fort: 'keys.fort', flash: 'keys.flash',
};
const nameOf = (a: BindableAction): string => (a.startsWith('build') ? t('keys.build', { n: a.slice(5) }) : t(NAMES[a]!));

export interface ControlsPage {
  root: HTMLElement;
  /** Take a key while listening. Returns false when not listening. */
  capture(e: KeyboardEvent): boolean;
  /** Stop listening. Returns true when it was. */
  cancel(): boolean;
}

export function createControlsPage(slice: Slice<{ bind: KeyOverrides }>): ControlsPage {
  const root = el('div', { class: 'set-page keys-page', 'data-testid': 'keys-page' });
  const list = el('div', { class: 'keys-list' });
  const status = el('div', { class: 'micro keys-status', role: 'status', 'aria-live': 'polite', 'data-testid': 'keys-status' });
  const caps = new Map<BindableAction, HTMLElement>();
  const rows = new Map<BindableAction, HTMLButtonElement>();
  let listening: BindableAction | null = null;

  const render = () => {
    const bind = slice.get().bind;
    for (const [a, cap] of caps) {
      cap.textContent = listening === a ? t('keys.press') : keyLabel(bind[a] ?? DEFAULT_KEYS[a]);
      rows.get(a)!.classList.toggle('listening', listening === a);
    }
  };

  const cancel = (): boolean => {
    if (!listening) return false;
    listening = null;
    render();
    return true;
  };

  for (const a of BINDABLE) {
    const row = el('button', { type: 'button', class: 'keys-row', 'data-testid': `key-${a}` });
    const cap = el('kbd');
    row.append(el('span', {}, nameOf(a)), cap);
    row.addEventListener('click', () => {
      listening = listening === a ? null : a;
      status.textContent = '';
      render();
    });
    row.addEventListener('blur', () => { if (listening === a) cancel(); });
    caps.set(a, cap);
    rows.set(a, row);
    list.append(row);
  }

  const reset = el('button', { type: 'button', class: 'ghost', 'data-testid': 'keys-reset' }, t('keys.reset'));
  reset.addEventListener('click', () => {
    listening = null;
    status.textContent = '';
    slice.update((d) => { d.bind = {}; });
  });
  root.append(list, status, el('div', { class: 'micro' }, t('keys.fixed')), reset);
  slice.subscribe(render);
  render();

  return {
    root,
    cancel,
    capture(e) {
      if (!listening) return false;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') { cancel(); return true; }
      if (e.repeat || isReserved(e.code)) return true;
      const a = listening;
      listening = null;
      const r = rebind(slice.get().bind, a, e.code);
      status.textContent = r.moved ? t('keys.moved', { key: keyLabel(e.code), action: nameOf(r.moved) }) : '';
      slice.update((d) => { d.bind = r.keys; });
      render();
      return true;
    },
  };
}

// Desktop shell UI (ST-A, docs/tech/STEAM.md §4): QUIT TO DESKTOP with an inline confirm during a run, and the
// Display rows (mode, window size) for the settings panel slot. Built only by features/desktop.ts in the steam build.
import type { DisplayConfig, DisplayMode } from '../app/desktop/bridge';
import { t } from './i18n';
import { el } from './dom';
import './css/desktop.css';

export interface QuitControl {
  root: HTMLElement;
  /** Back to the single QUIT button (the screen was hidden or the run ended). */
  reset(): void;
}

/**
 * QUIT TO DESKTOP. When `needsConfirm()` is true (a run is in progress) the first press opens one inline question in
 * the same slot, saying what is kept; otherwise it quits at once. `where` keeps test ids unique per screen.
 */
export function createQuitControl(where: string, needsConfirm: () => boolean, onQuit: () => void): QuitControl {
  const root = el('div', { class: 'desk-quit', 'data-testid': `desk-quit-${where}` });
  const quit = el('button', { class: 'ghost', 'data-testid': `desk-quit-open-${where}` }, t('desk.quit'));
  const ask = el('div', { class: 'desk-quit-ask hidden', role: 'group', 'aria-label': t('desk.quit') });
  const msg = el('p', { class: 'micro desk-quit-msg', id: `desk-quit-msg-${where}` }, t('desk.quitKept'));
  const yes = el('button', { class: 'ghost desk-quit-yes', 'data-testid': `desk-quit-yes-${where}`, 'aria-describedby': msg.id }, t('desk.quitYes'));
  const no = el('button', { class: 'ghost', 'data-testid': `desk-quit-no-${where}` }, t('desk.quitNo'));
  const row = el('div', { class: 'desk-quit-row' });
  row.append(yes, no);
  ask.append(msg, row);
  root.append(quit, ask);

  const reset = () => {
    const wasOpen = !ask.classList.contains('hidden');
    ask.classList.add('hidden');
    quit.classList.remove('hidden');
    if (wasOpen && root.contains(document.activeElement)) quit.focus();
  };
  quit.addEventListener('click', () => {
    if (!needsConfirm()) { onQuit(); return; }
    quit.classList.add('hidden');
    ask.classList.remove('hidden');
    no.focus(); // the safe choice has focus; QUIT needs a deliberate move
  });
  yes.addEventListener('click', onQuit);
  no.addEventListener('click', reset);
  return { root, reset };
}

export interface DisplayApi {
  get(): Promise<DisplayConfig | null>;
  set(c: DisplayConfig): Promise<DisplayConfig | null>;
  list(): Promise<{ width: number; height: number }[]>;
}

export interface DisplayRows {
  root: HTMLElement;
  /** Re-read mode, size and the size list from the shell. */
  refresh(): Promise<void>;
}

const sizeValue = (w: number, h: number) => `${w}x${h}`;

/** Display rows in the settings panel's markup (`set-row`, `set-seg`, `set-opts`; select like the language row). */
export function createDisplayRows(api: DisplayApi): DisplayRows {
  const root = el('div', { class: 'desk-display', 'data-testid': 'set-display' });
  let current: DisplayConfig = { mode: 'fullscreen', width: 1280, height: 720 };

  const group = el('div', { class: 'set-row set-seg', role: 'radiogroup', 'aria-label': t('desk.display'), 'data-testid': 'set-display-mode' });
  const name = el('span', { class: 'set-name' }, t('desk.display'));
  name.append(el('small', {}, t('desk.toggleHint')));
  const opts = el('div', { class: 'set-opts' });
  const radios = new Map<DisplayMode, HTMLInputElement>();
  for (const [mode, label] of [['fullscreen', t('desk.fullscreen')], ['windowed', t('desk.windowed')]] as const) {
    const input = el('input', { type: 'radio', name: 'set-display-mode', value: mode, 'data-testid': `set-display-${mode}` });
    input.addEventListener('change', () => { if (input.checked) void apply({ ...current, mode }); });
    radios.set(mode, input);
    const opt = el('label');
    opt.append(input, el('span', {}, label));
    opts.append(opt);
  }
  group.append(name, opts);

  const select = el('select', { 'data-testid': 'set-window-size', 'aria-label': t('desk.size') });
  select.addEventListener('change', () => {
    const [w, h] = select.value.split('x').map(Number);
    if (w && h) void apply({ mode: 'windowed', width: w, height: h });
  });
  const sizeRow = el('label', { class: 'set-row set-lang desk-size' });
  sizeRow.append(el('span', { class: 'set-name' }, t('desk.size')), select);
  root.append(group, sizeRow);

  const show = (c: DisplayConfig) => {
    current = c;
    for (const [mode, r] of radios) r.checked = c.mode === mode;
    sizeRow.classList.toggle('hidden', c.mode !== 'windowed');
    const v = sizeValue(c.width, c.height);
    if (!Array.from(select.options).some((o) => o.value === v)) select.append(el('option', { value: v }, `${c.width} × ${c.height}`));
    select.value = v;
  };

  async function apply(c: DisplayConfig): Promise<void> {
    try {
      const r = await api.set(c);
      if (r) show(r);
    } catch { /* shell gone: keep the rows as they are */ }
  }

  async function refresh(): Promise<void> {
    try {
      const [c, sizes] = await Promise.all([api.get(), api.list()]);
      select.replaceChildren(...sizes.map((s, i) => el('option', { value: sizeValue(s.width, s.height) },
        i === sizes.length - 1 ? t('desk.native', { w: s.width, h: s.height }) : `${s.width} × ${s.height}`)));
      if (c) show(c);
    } catch { /* keep the last values */ }
  }

  return { root, refresh };
}

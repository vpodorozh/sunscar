// Settings panel (roadmap 1.3): an overlay layer over the start or pause screen. Native controls only (range,
// checkbox switch, radio group) so keyboard and assistive tech work without extra code.
import { LOCALE_NAMES, LOCALES, REVIEWED_LOCALES, t, type Locale, type MsgId } from './i18n';
import { UI_SCALES, type Settings, type SettingsStore } from '../app/settings';
import { el } from './dom';
import { createControlsPage } from './controls';
import type { KeyOverrides } from '../app/keys';
import type { Slice } from '../app/profile';
import './css/settings.css';

/** Language override: applies on reload (the owner of the store does that). */
export interface LanguageControl { value: Locale | 'auto'; onChange(v: Locale | 'auto'): void }

export interface SettingsPanel {
  root: HTMLElement;
  /** Put focus on the first control. */
  focus(): void;
  /** ST-0: empty containers other features fill. `display`: ST-A's Display rows (desktop shell only). */
  slots: { display: HTMLElement; profile: HTMLElement };
  /** Escape / B: stop listening for a key, drop a confirm, or leave a sub-page. False: nothing left, close. */
  back(): boolean;
  /** A keydown while the CONTROLS page listens for a key. */
  capture(e: KeyboardEvent): boolean;
  /** Back to the first page (on close). */
  reset(): void;
}

type SliderKey = 'master' | 'music' | 'sfx' | 'shake' | 'renderScale' | 'padDeadzone' | 'padCursorSpeed';
type SegKey = 'quality' | 'speed' | 'uiScale';
type Choice<K extends SegKey> = [label: string, value: Settings[K]];

const SLIDERS: [SliderKey, MsgId, string][] = [
  ['master', 'settings.master', 'set-master'], ['music', 'settings.music', 'set-music'], ['sfx', 'settings.sfx', 'set-sfx'], ['shake', 'settings.shake', 'set-shake'],
];
const QUALITY: [MsgId, Settings['quality']][] = [['settings.auto', 'auto'], ['settings.high', 'desktop'], ['settings.medium', 'mobile-high'], ['settings.low', 'mobile-low']];
const SPEED: Choice<'speed'>[] = [['1×', 1], ['2×', 2]];
/** Percent ranges for the sliders that are not 0–100 in steps of 5. */
const RANGES: Partial<Record<SliderKey, [min: number, max: number, step: number]>> = {
  renderScale: [50, 100, 10], padDeadzone: [5, 40, 1], padCursorSpeed: [50, 200, 10],
};

/**
 * `openGuide`: opens the player guide (public/guide.html) outside the game; the GUIDE button is left out without it
 * (portal builds may not link out).
 */
export function createSettingsPanel(
  store: SettingsStore, onClose: () => void, lang: LanguageControl, keys: Slice<{ bind: KeyOverrides }>,
  openGuide?: () => void,
): SettingsPanel {
  const syncs: ((s: Readonly<Settings>) => void)[] = [];

  const slider = (key: SliderKey, label: string, testid: string) => {
    const [min, max, step] = RANGES[key] ?? [0, 100, 5];
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'data-testid': testid, 'aria-label': label });
    const out = el('output', { class: 'num', 'aria-hidden': 'true' });
    const show = () => { out.textContent = `${input.value}%`; input.style.setProperty('--fill', `${((Number(input.value) - min) / (max - min)) * 100}%`); };
    input.addEventListener('input', () => { show(); store.set(key, Number(input.value) / 100); });
    syncs.push((s) => { input.value = String(Math.round(s[key] * 100)); show(); });
    const row = el('label', { class: 'set-row' });
    row.append(el('span', { class: 'set-name' }, label), input, out);
    return row;
  };

  const toggle = (label: string, testid: string, read: (s: Readonly<Settings>) => boolean, write: (on: boolean) => void) => {
    const input = el('input', { type: 'checkbox', role: 'switch', 'data-testid': testid, 'aria-label': label });
    input.addEventListener('change', () => write(input.checked));
    // Enter toggles too (native checkboxes only take Space)
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.click(); });
    syncs.push((s) => { input.checked = read(s); });
    const row = el('label', { class: 'set-row set-toggle' });
    row.append(el('span', { class: 'set-name' }, label), input, el('span', { class: 'set-state', 'aria-hidden': 'true', 'data-on': t('settings.on'), 'data-off': t('settings.off') }));
    return row;
  };

  const segmented = <K extends SegKey>(key: K, label: string, testid: string, choices: Choice<K>[], note?: string) => {
    const group = el('div', { class: 'set-row set-seg', role: 'radiogroup', 'aria-label': label, 'data-testid': testid });
    const opts = el('div', { class: 'set-opts' });
    for (const [text, value] of choices) {
      const input = el('input', { type: 'radio', name: testid, value: String(value) });
      input.addEventListener('change', () => { if (input.checked) store.set(key, value); });
      syncs.push((s) => { input.checked = s[key] === value; });
      const opt = el('label');
      opt.append(input, el('span', {}, text));
      opts.append(opt);
    }
    const name = el('span', { class: 'set-name' }, label);
    if (note) name.append(el('small', {}, note));
    group.append(name, opts);
    return group;
  };

  function language(): HTMLElement {
    const select = el('select', { 'data-testid': 'set-language', 'aria-label': t('settings.language') });
    const draft = (name: string) => `${name} · ${t('settings.machine')}`;
    select.append(el('option', { value: 'auto' }, draft(t('settings.auto'))));
    for (const l of LOCALES) {
      select.append(el('option', { value: l, lang: l }, REVIEWED_LOCALES.includes(l) ? LOCALE_NAMES[l] : draft(LOCALE_NAMES[l])));
    }
    select.value = lang.value;
    select.addEventListener('change', () => lang.onChange(select.value as Locale | 'auto'));
    const row = el('label', { class: 'set-row set-lang' });
    const name = el('span', { class: 'set-name' }, t('settings.language'));
    name.append(el('small', {}, t('settings.reload')));
    row.append(name, select);
    return row;
  }

  const close = el('button', { class: 'big', 'data-testid': 'settings-close' }, t('common.done'));
  close.addEventListener('click', onClose);

  const panel = el('div', { class: 'settings-panel', 'data-testid': 'settings-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title' });
  const grid = el('div', { class: 'set-grid' });
  /** Phones: the panel fits one screen, so the scale rows are not offered and pad rows appear once a pad is used. */
  const marked = (row: HTMLElement, cls: 'set-no-phone' | 'set-pad') => { row.classList.add(cls); return row; };
  grid.append(
    ...SLIDERS.map(([k, l, id]) => slider(k, t(l), id)),
    toggle(t('settings.flash'), 'set-flash', (s) => s.flash === 'reduced', (on) => store.set('flash', on ? 'reduced' : 'full')),
    toggle(t('settings.hitstop'), 'set-hitstop', (s) => s.hitstop, (on) => store.set('hitstop', on)),
    toggle(t('settings.numbers'), 'set-numbers', (s) => s.damageNumbers, (on) => store.set('damageNumbers', on)),
    segmented('speed', t('settings.speed'), 'set-speed', SPEED),
    segmented('quality', t('settings.quality'), 'set-quality', QUALITY.map(([id, v]): Choice<'quality'> => [t(id), v]), t('settings.reload')),
    marked(segmented('uiScale', t('settings.uiScale'), 'set-uiscale', UI_SCALES.map((v): Choice<'uiScale'> => [v === 'auto' ? t('settings.auto') : `${v}%`, v])), 'set-no-phone'),
    marked(slider('renderScale', t('settings.renderScale'), 'set-renderscale'), 'set-no-phone'),
    ...[
      slider('padDeadzone', t('settings.padDeadzone'), 'set-pad-deadzone'),
      slider('padCursorSpeed', t('settings.padSpeed'), 'set-pad-speed'),
      toggle(t('settings.padInvertY'), 'set-pad-invert', (s) => s.padInvertY, (on) => store.set('padInvertY', on)),
      toggle(t('settings.padVibration'), 'set-pad-vibration', (s) => s.padVibration, (on) => store.set('padVibration', on)),
    ].map((row) => marked(row, 'set-pad')),
    language(),
  );
  // ST-0 slot (collapses while empty): the desktop shell's Display rows (STEAM.md §4), mounted by ST-A
  const display = el('div', { class: 'set-grid set-extra', 'data-settings-slot': 'display' });
  const title = el('h2', { id: 'settings-title' }, t('settings.title'));

  // sub-pages replace the grid: CONTROLS (key bindings) and PROFILE (filled by features/profile-io.ts)
  const main = el('div', { class: 'set-page', 'data-testid': 'settings-main' });
  const controls = createControlsPage(keys);
  const profilePage = el('div', { class: 'set-page hidden', 'data-testid': 'profile-page' });
  const profile = el('div', { class: 'set-profile', 'data-settings-slot': 'profile' });
  profilePage.append(profile);
  controls.root.classList.add('hidden');

  const nav = el('div', { class: 'set-nav' });
  const openKeys = el('button', { type: 'button', class: 'ghost set-open-keys', 'data-testid': 'settings-controls' }, t('settings.controls'));
  const openProfile = el('button', { type: 'button', class: 'ghost', 'data-testid': 'settings-profile' }, t('settings.profile'));
  nav.append(openKeys, openProfile);
  if (openGuide) {
    const guide = el('button', { type: 'button', class: 'ghost', 'data-testid': 'settings-guide' }, t('settings.guide'));
    guide.append(el('span', { 'aria-hidden': 'true' }, ' ↗'));
    guide.addEventListener('click', openGuide);
    nav.append(guide);
  }
  const back = el('button', { type: 'button', class: 'big alt hidden', 'data-testid': 'settings-back' }, t('settings.back'));

  let page: 'main' | 'controls' | 'profile' = 'main';
  const show = (next: typeof page) => {
    const prev = page;
    page = next;
    controls.cancel();
    main.classList.toggle('hidden', page !== 'main');
    nav.classList.toggle('hidden', page !== 'main');
    controls.root.classList.toggle('hidden', page !== 'controls');
    profilePage.classList.toggle('hidden', page !== 'profile');
    back.classList.toggle('hidden', page === 'main');
    close.classList.toggle('hidden', page !== 'main');
    title.textContent = t(page === 'main' ? 'settings.title' : page === 'controls' ? 'settings.controls' : 'settings.profile');
    profile.dispatchEvent(new CustomEvent('page', { detail: page }));
    if (prev === next) return;
    if (next === 'main') (prev === 'controls' ? openKeys : openProfile).focus();
    else (next === 'controls' ? controls.root : profile).querySelector<HTMLElement>('button')?.focus();
  };
  openKeys.addEventListener('click', () => show('controls'));
  openProfile.addEventListener('click', () => show('profile'));
  back.addEventListener('click', () => show('main'));

  main.append(grid, display);
  // one row for the page buttons and DONE / BACK: the panel stays one screen tall on a short landscape phone
  const foot = el('div', { class: 'set-nav' });
  foot.append(nav, back, close);
  panel.append(title, main, controls.root, profilePage, foot);

  const root = el('div', { class: 'screen settings-layer hidden' });
  root.append(panel);

  const sync = (s: Readonly<Settings>) => { for (const f of syncs) f(s); };
  sync(store.get());
  store.subscribe(sync);

  return {
    root,
    focus: () => grid.querySelector('input')?.focus(),
    slots: { display, profile },
    back() {
      if (controls.cancel()) return true;
      // an open confirm (profile reset) closes first
      const cancel = profile.querySelector<HTMLElement>('[data-confirm-cancel]');
      if (page === 'profile' && cancel && !cancel.closest('.hidden')) { cancel.click(); return true; }
      if (page === 'main') return false;
      show('main');
      return true;
    },
    capture: (e) => controls.capture(e),
    reset: () => show('main'),
  };
}

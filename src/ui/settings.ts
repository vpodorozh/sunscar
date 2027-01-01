// Settings panel (roadmap 1.3): an overlay layer over the start or pause screen. Native controls only (range,
// checkbox switch, radio group) so keyboard and assistive tech work without extra code.
import type { Settings, SettingsStore } from '../app/settings';
import { el } from './dom';
import './css/settings.css';

export interface SettingsPanel {
  root: HTMLElement;
  /** Put focus on the first control. */
  focus(): void;
}

type SliderKey = 'master' | 'music' | 'sfx' | 'shake';
type Choice<K extends 'quality' | 'speed'> = [label: string, value: Settings[K]];

const SLIDERS: [SliderKey, string, string][] = [
  ['master', 'MASTER', 'set-master'], ['music', 'MUSIC', 'set-music'], ['sfx', 'EFFECTS', 'set-sfx'], ['shake', 'SCREEN SHAKE', 'set-shake'],
];
const QUALITY: Choice<'quality'>[] = [['AUTO', 'auto'], ['HIGH', 'desktop'], ['MEDIUM', 'mobile-high'], ['LOW', 'mobile-low']];
const SPEED: Choice<'speed'>[] = [['1×', 1], ['2×', 2]];

export function createSettingsPanel(store: SettingsStore, onClose: () => void): SettingsPanel {
  const syncs: ((s: Readonly<Settings>) => void)[] = [];

  const slider = (key: SliderKey, label: string, testid: string) => {
    const input = el('input', { type: 'range', min: '0', max: '100', step: '5', 'data-testid': testid, 'aria-label': label });
    const out = el('output', { class: 'num', 'aria-hidden': 'true' });
    const show = () => { out.textContent = `${input.value}%`; input.style.setProperty('--fill', `${input.value}%`); };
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
    row.append(el('span', { class: 'set-name' }, label), input, el('span', { class: 'set-state', 'aria-hidden': 'true' }));
    return row;
  };

  const segmented = <K extends 'quality' | 'speed'>(key: K, label: string, testid: string, choices: Choice<K>[], note?: string) => {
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

  const close = el('button', { class: 'big', 'data-testid': 'settings-close' }, 'DONE');
  close.addEventListener('click', onClose);

  const panel = el('div', { class: 'settings-panel', 'data-testid': 'settings-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title' });
  const grid = el('div', { class: 'set-grid' });
  grid.append(
    ...SLIDERS.map(([k, l, t]) => slider(k, l, t)),
    toggle('REDUCE FLASHES', 'set-flash', (s) => s.flash === 'reduced', (on) => store.set('flash', on ? 'reduced' : 'full')),
    toggle('HIT-STOP', 'set-hitstop', (s) => s.hitstop, (on) => store.set('hitstop', on)),
    toggle('DAMAGE NUMBERS', 'set-numbers', (s) => s.damageNumbers, (on) => store.set('damageNumbers', on)),
    segmented('speed', 'START SPEED', 'set-speed', SPEED),
    segmented('quality', 'QUALITY', 'set-quality', QUALITY, 'applies on reload'),
  );
  panel.append(el('h2', { id: 'settings-title' }, 'SETTINGS'), grid, close);

  const root = el('div', { class: 'screen settings-layer hidden' });
  root.append(panel);

  const sync = (s: Readonly<Settings>) => { for (const f of syncs) f(s); };
  sync(store.get());
  store.subscribe(sync);

  return { root, focus: () => grid.querySelector('input')?.focus() };
}

// Profile export / import / reset (roadmap 1.1), mounted in the pause screen `footer` slot. Minimal ghost buttons.
import { t } from '../../ui/i18n';
import { el } from '../../ui/dom';
import type { AppContext, Feature } from '../features';

const RESET_WINDOW_MS = 3000;

function init(ctx: AppContext): void {
  const { profile } = ctx;
  const root = el('div', { class: 'profile-io', 'data-testid': 'profile-io' });
  const row = el('div', { class: 'profile-io-row' });
  const exportBtn = el('button', { class: 'ghost', 'data-testid': 'profile-export' }, t('io.export'));
  const importBtn = el('button', { class: 'ghost', 'data-testid': 'profile-import' }, t('io.import'));
  const resetBtn = el('button', { class: 'ghost', 'data-testid': 'profile-reset' }, t('io.reset'));
  row.append(exportBtn, importBtn, resetBtn);

  const box = el('div', { class: 'profile-io-box hidden' });
  const code = el('textarea', { class: 'num', 'data-testid': 'profile-code', 'aria-label': t('io.codeLabel'), rows: '3', spellcheck: 'false' });
  // keep typing out of the game's keyboard shortcuts (window keydown listener)
  code.addEventListener('keydown', (e) => e.stopPropagation());
  code.addEventListener('keyup', (e) => e.stopPropagation());
  const apply = el('button', { class: 'ghost hidden', 'data-testid': 'profile-apply' }, t('io.apply'));
  box.append(code, apply);

  const status = el('div', { class: 'micro profile-io-status', 'data-testid': 'profile-status', role: 'status', 'aria-live': 'polite' });
  const warn = el('div', { class: 'micro profile-io-warn hidden', 'data-testid': 'profile-not-saved' }, t('io.notSaved'));
  root.append(row, box, status, warn);

  const say = (t: string) => { status.textContent = t; };
  const openBox = (mode: 'export' | 'import') => {
    box.classList.remove('hidden');
    apply.classList.toggle('hidden', mode !== 'import');
    code.readOnly = mode === 'export';
    code.placeholder = mode === 'import' ? t('io.paste') : '';
  };

  exportBtn.addEventListener('click', () => {
    const c = profile.exportCode();
    code.value = c;
    openBox('export');
    code.select();
    say(t('io.shown'));
    navigator.clipboard?.writeText(c).then(() => say(t('io.copied')), () => { /* clipboard blocked: code stays visible */ });
  });

  importBtn.addEventListener('click', () => {
    code.value = '';
    openBox('import');
    say(t('io.paste'));
    code.focus();
  });

  apply.addEventListener('click', () => {
    const r = profile.importCode(code.value);
    if (r.ok) {
      say(t('io.imported'));
      box.classList.add('hidden');
    } else say(t(`io.err.${r.reason}`));
  });

  let armedUntil = 0;
  let disarm: ReturnType<typeof setTimeout> | null = null;
  resetBtn.addEventListener('click', () => {
    const now = performance.now();
    if (now < armedUntil) {
      armedUntil = 0;
      if (disarm) clearTimeout(disarm);
      resetBtn.textContent = t('io.reset');
      profile.resetAll();
      box.classList.add('hidden');
      say(t('io.resetDone'));
      return;
    }
    armedUntil = now + RESET_WINDOW_MS;
    resetBtn.textContent = t('io.resetConfirm');
    disarm = setTimeout(() => { armedUntil = 0; resetBtn.textContent = t('io.reset'); }, RESET_WINDOW_MS);
  });

  // refresh the persistence warning whenever the pause screen may be visible
  ctx.onFrame(() => {
    if (!ctx.game.loop.paused) return;
    warn.classList.toggle('hidden', profile.persistent);
  });

  ctx.screens.pause.slot('footer').append(root);
}

export default { id: 'profile-io', order: 900, init } satisfies Feature;

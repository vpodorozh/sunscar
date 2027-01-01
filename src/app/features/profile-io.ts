// Profile export / import / reset (roadmap 1.1), mounted in the pause screen `footer` slot. Minimal ghost buttons.
import { el } from '../../ui/dom';
import type { AppContext, Feature } from '../features';

const S = {
  export: 'EXPORT',
  import: 'IMPORT',
  reset: 'RESET',
  resetConfirm: 'TAP AGAIN TO RESET',
  apply: 'APPLY',
  codeLabel: 'Profile code',
  copied: 'Code copied',
  shown: 'Copy this code',
  pastePrompt: 'Paste a profile code',
  imported: 'Profile imported',
  resetDone: 'Profile reset',
  notSaved: 'Progress is not saved on this device',
  errors: { format: 'Not a profile code', checksum: 'Code is damaged', version: 'Code is from a newer version' },
} as const;

const RESET_WINDOW_MS = 3000;

function init(ctx: AppContext): void {
  const { profile } = ctx;
  const root = el('div', { class: 'profile-io', 'data-testid': 'profile-io' });
  const row = el('div', { class: 'profile-io-row' });
  const exportBtn = el('button', { class: 'ghost', 'data-testid': 'profile-export' }, S.export);
  const importBtn = el('button', { class: 'ghost', 'data-testid': 'profile-import' }, S.import);
  const resetBtn = el('button', { class: 'ghost', 'data-testid': 'profile-reset' }, S.reset);
  row.append(exportBtn, importBtn, resetBtn);

  const box = el('div', { class: 'profile-io-box hidden' });
  const code = el('textarea', { class: 'num', 'data-testid': 'profile-code', 'aria-label': S.codeLabel, rows: '3', spellcheck: 'false' });
  // keep typing out of the game's keyboard shortcuts (window keydown listener)
  code.addEventListener('keydown', (e) => e.stopPropagation());
  code.addEventListener('keyup', (e) => e.stopPropagation());
  const apply = el('button', { class: 'ghost hidden', 'data-testid': 'profile-apply' }, S.apply);
  box.append(code, apply);

  const status = el('div', { class: 'micro profile-io-status', 'data-testid': 'profile-status', role: 'status', 'aria-live': 'polite' });
  const warn = el('div', { class: 'micro profile-io-warn hidden', 'data-testid': 'profile-not-saved' }, S.notSaved);
  root.append(row, box, status, warn);

  const say = (t: string) => { status.textContent = t; };
  const openBox = (mode: 'export' | 'import') => {
    box.classList.remove('hidden');
    apply.classList.toggle('hidden', mode !== 'import');
    code.readOnly = mode === 'export';
    code.placeholder = mode === 'import' ? S.pastePrompt : '';
  };

  exportBtn.addEventListener('click', () => {
    const c = profile.exportCode();
    code.value = c;
    openBox('export');
    code.select();
    say(S.shown);
    navigator.clipboard?.writeText(c).then(() => say(S.copied), () => { /* clipboard blocked: code stays visible */ });
  });

  importBtn.addEventListener('click', () => {
    code.value = '';
    openBox('import');
    say(S.pastePrompt);
    code.focus();
  });

  apply.addEventListener('click', () => {
    const r = profile.importCode(code.value);
    if (r.ok) {
      say(S.imported);
      box.classList.add('hidden');
    } else say(S.errors[r.reason]);
  });

  let armedUntil = 0;
  let disarm: ReturnType<typeof setTimeout> | null = null;
  resetBtn.addEventListener('click', () => {
    const now = performance.now();
    if (now < armedUntil) {
      armedUntil = 0;
      if (disarm) clearTimeout(disarm);
      resetBtn.textContent = S.reset;
      profile.resetAll();
      box.classList.add('hidden');
      say(S.resetDone);
      return;
    }
    armedUntil = now + RESET_WINDOW_MS;
    resetBtn.textContent = S.resetConfirm;
    disarm = setTimeout(() => { armedUntil = 0; resetBtn.textContent = S.reset; }, RESET_WINDOW_MS);
  });

  // refresh the persistence warning whenever the pause screen may be visible
  ctx.onFrame(() => {
    if (!ctx.game.loop.paused) return;
    warn.classList.toggle('hidden', profile.persistent);
  });

  ctx.screens.pause.slot('footer').append(root);
}

export default { id: 'profile-io', order: 900, init } satisfies Feature;

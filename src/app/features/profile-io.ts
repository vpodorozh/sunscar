// Profile export / import / reset (roadmap 1.1), mounted in the pause screen `footer` slot. Minimal ghost buttons.
// Steam build (STEAM.md D11, no text entry anywhere): EXPORT becomes COPY CODE and IMPORT becomes PASTE FROM
// CLIPBOARD; the textarea is never created there.
import { t } from '../../ui/i18n';
import { el } from '../../ui/dom';
import type { AppContext, Feature } from '../features';
import type { Profile } from '../profile';

const RESET_WINDOW_MS = 3000;

/** COPY CODE / PASTE FROM CLIPBOARD (steam build). Status text only; the clipboard is the only transport. */
function clipboardButtons(profile: Profile, say: (text: string) => void): HTMLElement[] {
  const copy = el('button', { class: 'ghost', 'data-testid': 'profile-export' }, t('desk.copyCode'));
  const paste = el('button', { class: 'ghost', 'data-testid': 'profile-import' }, t('desk.pasteCode'));
  copy.addEventListener('click', () => {
    const c = profile.exportCode();
    const clip = navigator.clipboard;
    if (!clip) { say(t('desk.clipBlocked')); return; }
    clip.writeText(c).then(() => say(t('io.copied')), () => say(t('desk.clipBlocked')));
  });
  paste.addEventListener('click', () => {
    const clip = navigator.clipboard;
    if (!clip) { say(t('desk.clipBlocked')); return; }
    clip.readText().then((text) => {
      if (!text.trim()) { say(t('desk.clipEmpty')); return; }
      const r = profile.importCode(text.trim());
      say(r.ok ? t('io.imported') : t(`io.err.${r.reason}`));
    }, () => say(t('desk.clipBlocked')));
  });
  return [copy, paste];
}

function init(ctx: AppContext): void {
  const { profile } = ctx;
  const root = el('div', { class: 'profile-io', 'data-testid': 'profile-io' });
  const row = el('div', { class: 'profile-io-row' });
  const status = el('div', { class: 'micro profile-io-status', 'data-testid': 'profile-status', role: 'status', 'aria-live': 'polite' });
  const say = (text: string) => { status.textContent = text; };
  if (import.meta.env.VITE_PORTAL === 'steam') {
    const resetBtn = el('button', { class: 'ghost', 'data-testid': 'profile-reset' }, t('io.reset'));
    row.append(...clipboardButtons(profile, say), resetBtn);
    root.append(row, status);
    finish(ctx, root, resetBtn, say, () => {});
    return;
  }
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

  root.append(row, box, status);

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

  finish(ctx, root, resetBtn, say, () => box.classList.add('hidden'));
}

/** RESET (tap twice), the not-saved warning and mounting: shared by both variants. */
function finish(ctx: AppContext, root: HTMLElement, resetBtn: HTMLButtonElement, say: (text: string) => void, onReset: () => void): void {
  const { profile } = ctx;
  const warn = el('div', { class: 'micro profile-io-warn hidden', 'data-testid': 'profile-not-saved' }, t('io.notSaved'));
  root.append(warn);

  let armedUntil = 0;
  let disarm: ReturnType<typeof setTimeout> | null = null;
  resetBtn.addEventListener('click', () => {
    const now = performance.now();
    if (now < armedUntil) {
      armedUntil = 0;
      if (disarm) clearTimeout(disarm);
      resetBtn.textContent = t('io.reset');
      profile.resetAll();
      onReset();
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

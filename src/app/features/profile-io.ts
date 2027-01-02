// Profile export / import / reset (roadmap 1.1), on the PROFILE page of Settings (review S5). Minimal ghost buttons.
// RESET asks first: CANCEL has the focus, and the wipe needs a held press (mouse, Enter / Space or pad A).
// Steam build (STEAM.md D11, no text entry anywhere): EXPORT becomes COPY CODE and IMPORT becomes PASTE FROM
// CLIPBOARD; the textarea is never created there.
import { t } from '../../ui/i18n';
import { el } from '../../ui/dom';
import type { AppContext, Feature } from '../features';
import type { Profile } from '../profile';

/** How long HOLD TO ERASE has to be held. */
export const RESET_HOLD_MS = 1500;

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

/** HOLD TO ERASE: `done` fires after RESET_HOLD_MS of one uninterrupted press; letting go earlier does nothing. */
function holdButton(done: () => void): { button: HTMLButtonElement; stop(): void } {
  const button = el('button', { type: 'button', class: 'ghost hold-erase', 'data-testid': 'profile-reset-confirm', 'data-hold': '' });
  button.append(el('span', {}, t('io.hold')));
  button.style.setProperty('--hold', `${RESET_HOLD_MS}ms`);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    button.classList.remove('holding');
  };
  const start = () => {
    if (timer !== null) return;
    button.classList.add('holding');
    timer = setTimeout(() => { stop(); done(); }, RESET_HOLD_MS);
  };
  const isPress = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
  button.addEventListener('pointerdown', (e) => { if (e.button === 0) start(); });
  button.addEventListener('keydown', (e) => { if (isPress(e)) { e.preventDefault(); if (!e.repeat) start(); } });
  button.addEventListener('keyup', (e) => { if (isPress(e)) { e.preventDefault(); stop(); } });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'holdend']) button.addEventListener(ev, stop);
  button.addEventListener('holdstart', start); // pad A (features/padnav.ts)
  button.addEventListener('contextmenu', (e) => e.preventDefault()); // long touch
  return { button, stop };
}

/** RESET behind its confirm, the not-saved warning and mounting: shared by both variants. */
function finish(ctx: AppContext, root: HTMLElement, resetBtn: HTMLButtonElement, say: (text: string) => void, onReset: () => void): void {
  const { profile } = ctx;
  const ask = el('div', { class: 'profile-confirm hidden', role: 'alertdialog', 'aria-label': t('io.reset'), 'aria-describedby': 'profile-confirm-msg', 'data-testid': 'profile-confirm' });
  const cancel = el('button', { type: 'button', class: 'ghost', 'data-testid': 'profile-reset-cancel', 'data-confirm-cancel': '' }, t('io.cancel'));
  const close = () => {
    hold.stop();
    ask.classList.add('hidden');
    resetBtn.classList.remove('hidden');
  };
  const hold = holdButton(() => {
    close();
    profile.resetAll();
    onReset();
    say(t('io.resetDone'));
    resetBtn.focus();
  });
  const row = el('div', { class: 'profile-io-row' });
  row.append(cancel, hold.button);
  ask.append(el('p', { class: 'micro', id: 'profile-confirm-msg' }, t('io.confirm')), row);

  const warn = el('div', { class: 'micro profile-io-warn hidden', 'data-testid': 'profile-not-saved' }, t('io.notSaved'));
  root.append(ask, warn);

  resetBtn.addEventListener('click', () => {
    say('');
    resetBtn.classList.add('hidden');
    ask.classList.remove('hidden');
    cancel.focus(); // the safe choice has focus
  });
  cancel.addEventListener('click', () => { close(); resetBtn.focus(); });

  const host = ctx.overlay.querySelector('[data-settings-slot="profile"]');
  if (!host) throw new Error('settings profile slot missing');
  host.append(root);
  // every visit starts clean, with the persistence warning up to date
  host.addEventListener('page', () => {
    close();
    say('');
    onReset();
    warn.classList.toggle('hidden', profile.persistent);
  });
}

export default { id: 'profile-io', order: 900, init } satisfies Feature;

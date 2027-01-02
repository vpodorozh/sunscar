// Fortress Works UI (FORTRESS §3): the FORT chip and Green Flash button in the ability block, the Oasite counter and
// plating pips in the top-left block, and the fortress panel (ui/fortressPanel.ts). Syncs from game.state every
// frame, runs hold-to-forge (pointer and pad), closes the panel on the rules of §3, and gives purchase feedback.
import { actionLabel, onKeys } from '../keys';
import { FORT, FORT_PERMANENT, FORT_TRACKS, type FortTrack } from '../../sim/data/fortress';
import { forgePrice, platingCap, trackCost } from '../../sim/fortress';
import type { GameState, Result } from '../../sim/types';
import { el, elHtml, Flag, retrigger, Text } from '../../ui/dom';
import { FORT_GLYPH, FORT_ICON } from '../../ui/fortressIcons';
import { FortressPanel, type CardState } from '../../ui/fortressPanel';
import { glyph } from '../../ui/glyphs';
import { t } from '../../ui/i18n';
import { PHONE_QUERY } from '../../ui/turretPanel';
import type { AppContext, Feature } from '../features';
import { openFortress } from '../input';
import { padRuntime } from '../pad/runtime';

/** FORGE hold-to-repeat: first repeat after `first` s, then every `every` s (FORTRESS §3). */
export const FORGE_REPEAT = { first: 0.35, every: 0.14 } as const;

const active = (s: GameState) => s.phase === 'countdown' || s.phase === 'playing';

/** Chip pulse: a surplus is building up, or the Oasite held already pays for a card. */
export function chipPulse(s: GameState): boolean {
  if (!active(s)) return false;
  if (s.money >= 2 * forgePrice(s)) return true;
  const held = s.fort?.oasite ?? 0;
  if (held <= 0) return false;
  for (const tr of FORT_TRACKS) { const c = trackCost(s, tr); if (c.ok && c.cost <= held) return true; }
  return false;
}

function init(ctx: AppContext): void {
  const { game, hudRoot, hud, audio, inputMode } = ctx;
  const ui = game.ui;

  // ---- panel ----
  const panel = new FortressPanel({
    forge: (detail) => { if (detail === 0) doForge(); }, // pointer presses forge on pointerdown (hold-to-repeat)
    card: (track, state) => onCard(track, state),
    close: () => { ui.fortOpen = false; audio.ui('click'); },
  });
  hudRoot.append(panel.root);

  // ---- ability block: chip + flash button ----
  const abil = hudRoot.querySelector<HTMLElement>('.abil');
  const chip = el('button', { class: 'ab fort-chip', 'data-testid': 'fort-chip', title: t('fort.chipTitle', { key: actionLabel('fort') }), 'aria-label': t('fort.title') });
  const chipN = el('span', { class: 'cdt num' });
  const chipNum = el('b');
  chipN.append(elHtml('i', {}, FORT_GLYPH.oasite), chipNum);
  const rk = el('span', { class: 'rk' });
  const rkPips = [0, 1, 2].map(() => el('b'));
  rk.append(...rkPips);
  chip.append(elHtml('span', { class: 'ico' }, FORT_GLYPH.fortress), chipN, rk, glyph('fort'), el('span', { class: 'nm' }, t('fort.title')));
  chip.addEventListener('click', () => { if (!active(game.state)) return; openFortress(game, !ui.fortOpen); audio.ui('click'); });
  const chipTxt = new Text(chipNum);
  const chipPulseF = new Flag(chip, 'pulse');
  const chipOpenF = new Flag(chip, 'open');

  const flashBtn = el('button', { class: 'ab flash-btn hidden', 'data-testid': 'flash-button', title: t('fort.flashTitle', { key: actionLabel('flash') }), 'aria-label': t('fort.flash') });
  onKeys(() => {
    chip.title = t('fort.chipTitle', { key: actionLabel('fort') });
    flashBtn.title = t('fort.flashTitle', { key: actionLabel('flash') });
  });
  const sweep = el('span', { class: 'sweep' });
  const flashCd = el('span', { class: 'cdt num' });
  flashBtn.append(elHtml('span', { class: 'ico' }, FORT_ICON.flash), sweep, flashCd, glyph('flash'), el('span', { class: 'nm' }, t('fort.flash')));
  flashBtn.addEventListener('click', () => game.fireFlash());
  const flashCdTxt = new Text(flashCd);
  const flashReady = new Flag(flashBtn, 'ready');
  let sweepQ = -1;
  abil?.append(flashBtn, chip);

  // ---- top-left: Oasite counter (after the first forge), plating pips under the Core pips ----
  const money = hudRoot.querySelector<HTMLElement>('.tl .money');
  const oasRow = elHtml('div', { class: 'oas-row hidden', 'data-testid': 'hud-oasite' }, `<i>${FORT_GLYPH.oasite}</i>`);
  const oasNum = el('b', { class: 'num' });
  oasRow.append(oasNum, el('span', { class: 'micro' }, t('fort.oasite')));
  money?.after(oasRow);
  const oasTxt = new Text(oasNum);
  const platePips = el('div', { class: 'plate-pips hidden', 'data-testid': 'hud-plating' });
  hudRoot.querySelector('.tl .core')?.append(platePips);
  let pipEls: HTMLElement[] = [];
  let pipKey = '';

  // ---- actions ----
  function doForge(): Result {
    const r = game.forge();
    if (r.ok) panel.forged();
    return r;
  }
  function onCard(track: FortTrack, state: CardState): void {
    if (track === 'flash' && (game.state.fort?.charge ?? 0) > 0) { game.fireFlash(); return; }
    if (state === 'short') { panel.deny(track); audio.ui('deny'); return; }
    const r = game.fortify(track);
    if (r.ok) panel.bought(track);
  }

  // fortify / flash failures: deny on the panel (hud.onResult would shake the Solite counter for an Oasite shortfall)
  const prev = game.onResult;
  game.onResult = (action, r) => {
    if (action === 'fortify' || action === 'flash') {
      if (!r.ok) { audio.ui('deny'); if (action === 'flash') retrigger(flashBtn, 'deny'); else panel.deny(null); }
      return;
    }
    if (action === 'forge' && !r.ok) { panel.deny(null); stopHold(); }
    prev(action, r);
  };

  // ---- hold to forge ----
  let hold: 'ptr' | 'pad' | null = null;
  let holdAt = 0; // wall-clock ms of the press: the repeat follows real time, not the (clamped) frame dt
  let nextAt = 0;
  const stopHold = () => { hold = null; panel.forgeBtn.classList.remove('held'); };
  panel.forgeBtn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // keep focus where it was; no text selection / long-press menu
    if (!doForge().ok) return;
    hold = 'ptr'; holdAt = performance.now(); nextAt = FORGE_REPEAT.first;
    panel.forgeBtn.classList.add('held');
    panel.forgeBtn.setPointerCapture?.(e.pointerId);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) panel.forgeBtn.addEventListener(ev, () => { if (hold === 'ptr') stopHold(); });

  // ---- sheet bookkeeping (phones) ----
  const phone = window.matchMedia(PHONE_QUERY);
  let sheetOpen = false;
  let sheetH = 0;

  ctx.onFrame(() => {
    const s = game.state;
    const run = active(s) && !game.replaying;
    // close rules: selecting a pad, arming a card, orbital targeting, leaving the run
    if (ui.fortOpen && (!run || ui.selectedPad !== null || ui.armed !== null || ui.targeting !== null)) ui.fortOpen = false;
    const open = ui.fortOpen && run;
    panel.show(open);
    if (open) panel.update(s);
    else if (hold) stopHold();

    // pad: hold A on a focused FORGE repeats (the first press was padnav's click)
    const ps = padRuntime.state;
    if (open && inputMode.device() === 'pad' && ps.connected && document.activeElement === panel.forgeBtn) {
      if (ps.pressed.a) { hold = 'pad'; holdAt = performance.now(); nextAt = FORGE_REPEAT.first; panel.forgeBtn.classList.add('held'); }
      else if (hold === 'pad' && !ps.down.a) stopHold();
    } else if (hold === 'pad') stopHold();
    if (hold) {
      const holdT = (performance.now() - holdAt) / 1000;
      while (hold && holdT >= nextAt) {
        nextAt += FORGE_REPEAT.every;
        if (!doForge().ok) stopHold();
      }
    }

    // chip
    const f = s.fort;
    chipTxt.set(String(f?.oasite ?? 0));
    const rank = f ? f.array + f.battery + f.bastion : 0;
    for (let i = 0; i < rkPips.length; i++) rkPips[i]!.classList.toggle('on', rank >= [1, FORT.flash.rank, 10][i]!);
    chipPulseF.set(!open && chipPulse(s));
    chipOpenF.set(open);

    // flash button: while a charge is held, with the cooldown ring
    const charged = (f?.charge ?? 0) > 0;
    flashBtn.classList.toggle('hidden', !charged || !run);
    if (charged) {
      const cd = f!.flashT >= 0 ? FORT.flash.cooldown : f!.flashCd;
      const q = Math.round(Math.max(0, Math.min(1, cd / FORT.flash.cooldown)) * 360);
      if (q !== sweepQ) { sweepQ = q; sweep.style.background = q > 0 ? `conic-gradient(rgba(8,6,5,0.78) ${q}deg, transparent ${q}deg)` : 'transparent'; }
      flashCdTxt.set(f!.flashCd > 0 ? String(Math.ceil(f!.flashCd)) : '');
      flashReady.set(cd <= 0);
    }

    // Oasite counter + plating pips
    oasRow.classList.toggle('hidden', !f);
    oasTxt.set(String(f?.oasite ?? 0));
    const cap = platingCap(s);
    const plates = f?.plating ?? 0;
    const pk = `${cap}|${plates}`;
    if (pk !== pipKey) {
      const before = pipEls.filter((p) => p.classList.contains('on')).length;
      pipKey = pk;
      if (pipEls.length !== cap) {
        platePips.replaceChildren(...(pipEls = Array.from({ length: cap }, () => el('i'))));
        platePips.style.gridTemplateColumns = `repeat(${Math.max(10, Math.min(20, cap))}, 1fr)`;
      }
      pipEls.forEach((p, i) => p.classList.toggle('on', i < plates));
      for (let i = plates; i < before && i < pipEls.length; i++) retrigger(pipEls[i]!, 'shatter');
      platePips.classList.toggle('hidden', !f || (plates === 0 && (f.plating ?? 0) === 0 && before === 0));
    }

    // phone sheet: hide the build bar, lift the ability block, tell the camera
    const sheet = open && phone.matches;
    if (sheet) {
      const h = panel.root.offsetHeight;
      if (h !== sheetH) { sheetH = h; hudRoot.style.setProperty('--fort-sheet-h', `${h}px`); }
    }
    if (sheet !== sheetOpen) {
      sheetOpen = sheet;
      hudRoot.classList.toggle('has-fort-sheet', sheet);
      window.dispatchEvent(new CustomEvent('sunscar:layout'));
    }
  });

  ctx.onSimEvents((events) => {
    for (const e of events) {
      if (e.t !== 'fort') continue;
      if (e.k === 'forge') retrigger(oasRow, 'gain');
      else if (e.k === 'flashCast') hud.showCallout(t('callout.flash'), 'boss');
      else if (e.k === 'fortify' && FORT_PERMANENT.includes(FORT_TRACKS[e.a]!)) retrigger(chip, 'flashready');
    }
  });
}

export default { id: 'fortress', order: 150, init } satisfies Feature;

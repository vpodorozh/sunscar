// Controller-only UI navigation (ST-B, STEAM.md §3.3): every screen, overlay and the turret panel is a focus scope.
// With a pad: d-pad / left stick move focus spatially, A activates, B goes back, LB / RB switch tabs or segments,
// the right stick scrolls, Menu resumes from pause. Arrow keys get the same spatial moves in keyboard mode once focus
// is inside a menu. Scopes are listed here in priority order (the first open one traps navigation); UI modules only
// carry attributes. Also tags the START / RESUME key badges as glyphs and keeps the glyph mode in sync.
import { FocusManager, focusEl, focusTargets, scrollerFor, stepControl, type FocusScope, type NavDir } from '../../ui/focus';
import { refreshGlyphs, setGlyphMode, tagGlyph } from '../../ui/glyphs';
import type { AppContext, Feature } from '../features';
import { padRuntime } from '../pad/runtime';
import { PAD_DIRS } from '../pad/state';

const click = (root: ParentNode | null | undefined, sel: string): boolean => {
  const b = root?.querySelector<HTMLElement>(sel);
  if (!b || (b as HTMLButtonElement).disabled || b.closest('.hidden')) return false;
  b.click();
  return true;
};
const shown = (n: HTMLElement | null | undefined): n is HTMLElement => !!n && !n.classList.contains('hidden') && n.isConnected;

/** LB / RB inside a segmented row / radio group / tab list: click the previous / next option. */
function cycleGroup(focused: HTMLElement | null, dir: -1 | 1): boolean {
  const group = focused?.closest<HTMLElement>('.sel-seg, [role="radiogroup"], [role="tablist"]');
  if (!group || !focused) return false;
  const opts = focusTargets(group);
  const i = opts.findIndex((o) => o === focused || o.contains(focused) || focused.contains(o));
  const next = opts[i + dir];
  if (i < 0 || !next) return false;
  next.focus({ preventScroll: true });
  next.click();
  return true;
}

function init(ctx: AppContext): void {
  const { game, screens, overlay, hudRoot, inputMode } = ctx;
  const q = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = overlay) => root.querySelector<T>(sel);

  // ---- glyph mode + badges in files ST-B does not own ----
  setGlyphMode(inputMode.get());
  inputMode.subscribe((m) => setGlyphMode(m));
  const startKbd = q('[data-testid="start-button"] kbd', screens.start.root);
  if (startKbd) tagGlyph(startKbd, 'start');
  const resumeKbd = q('[data-testid="resume-button"] kbd', screens.pause.root);
  if (resumeKbd) tagGlyph(resumeKbd, 'resume');
  refreshGlyphs();

  // ---- scopes, highest priority first ----
  const panel = () => q('#turret-panel', hudRoot);
  const scopes: FocusScope[] = [
    {
      id: 'settings', root: () => q('.settings-layer'), open: () => shown(q('.settings-layer')),
      back: () => { q('.settings-layer')?.dispatchEvent(new CustomEvent('settings-back')); },
    },
    {
      id: 'arsenal', root: () => q('.arsenal-layer'), open: () => shown(q('.arsenal-layer')),
      initial: (r) => r.querySelector('[role="tab"][aria-selected="true"]'),
      back: () => { click(q('.arsenal-layer'), '[data-testid="arsenal-close"]'); },
      shoulder: (dir) => {
        const tabs = Array.from(q('.arsenal-layer')?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []);
        const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
        const next = tabs[i + dir];
        if (next) { next.click(); next.focus({ preventScroll: true }); }
      },
    },
    {
      id: 'rivals', root: () => q('.rivals-layer'), open: () => shown(q('.rivals-layer')),
      back: () => { click(q('.rivals-layer'), '[data-testid="rivals-close"]'); },
    },
    { // CAMPAIGN §6: mission select (ui/campaign.ts); START is data-focus-initial once a node is chosen
      id: 'campaign', root: () => q('.campaign-layer'), open: () => shown(q('.campaign-layer')),
      initial: (r) => r.querySelector('[data-testid="mission-start"]:not(:disabled)') ?? r.querySelector('[data-testid^="mission-node-"]'),
      back: () => { click(q('.campaign-layer'), '[data-testid="campaign-back"]'); },
    },
    {
      id: 'mutators', root: () => q('.sel-panel', screens.start.root),
      open: () => shown(screens.start.root) && shown(q('.sel-panel', screens.start.root)),
      back: () => { click(screens.start.root, '[data-testid="select-mutators-done"]'); },
    },
    {
      id: 'draft', root: () => q('.draft'), open: () => { const d = q('.draft'); return shown(d) && !d.classList.contains('out') && !!d.querySelector('.draft-card'); },
    },
    {
      id: 'pause', root: () => screens.pause.root, open: () => shown(screens.pause.root),
      initial: (r) => r.querySelector('[data-testid="resume-button"]'),
      back: () => game.pause(false),
    },
    {
      id: 'over', root: () => screens.over.root, open: () => shown(screens.over.root),
      initial: (r) => r.querySelector('[data-testid="retry-button"]'),
      back: () => { click(overlay, '.watch-bar:not(.hidden) [data-testid="watch-exit"]'); },
    },
    {
      id: 'start', root: () => screens.start.root, open: () => shown(screens.start.root),
      initial: (r) => r.querySelector('[data-testid="start-button"]'),
      shoulder: (dir, f) => { cycleGroup(f, dir); },
    },
    {
      id: 'watch', root: () => q('.watch-bar'), open: () => shown(q('.watch-bar')),
      initial: (r) => r.querySelector('[data-testid="watch-exit"]'),
      back: () => { click(q('.watch-bar'), '[data-testid="watch-exit"]'); },
    },
    { // fort: Fortress Works panel (FORTRESS §4.6); FORGE first, the flash card first while a charge is ready
      id: 'fortress', root: () => q('#fort-panel', hudRoot),
      open: () => game.ui.fortOpen && shown(q('#fort-panel', hudRoot)) && !game.loop.paused,
      initial: (r) => r.querySelector<HTMLElement>('[data-card="flash"].ready') ?? r.querySelector<HTMLElement>('[data-testid="fort-forge"]'),
      back: () => { game.ui.fortOpen = false; },
    },
    {
      id: 'turret', padOnly: true, root: panel,
      open: () => shown(panel()) && inputMode.device() === 'pad' && game.selectedTurret() !== undefined,
      initial: (r) => r.querySelector<HTMLElement>('[data-act="upgrade"]:not(:disabled)')
        ?? r.querySelector<HTMLElement>('[data-act="A"]:not(:disabled)')
        ?? r.querySelector<HTMLElement>('[data-act="B"]:not(:disabled)')
        ?? r.querySelector<HTMLElement>('[data-act="close"]'),
      back: () => { game.ui.selectedPad = null; game.ui.branchPrompt = false; },
      shoulder: (dir, f) => { cycleGroup(f, dir); },
    },
  ];
  const fm = new FocusManager(scopes);
  padRuntime.scope = () => fm.active()?.id ?? null;

  let holding: HTMLElement | null = null;

  // ---- pad driving, once per frame (after the pad feature polled) ----
  ctx.onFrame((dt) => {
    const padMode = inputMode.device() === 'pad';
    const hadFocus = fm.focused(fm.active()) !== null;
    const wasFort = fm.scope?.id === 'fortress'; // fort: scope of the last sync — the chord that opened the panel this frame must not close it
    const scope = fm.sync(padMode);
    if (!scope || !padMode) return;
    const st = padRuntime.state;
    if (!st.connected) return;
    const focused = fm.focused();
    // focus was just placed (first pad input, scope opened, control lost): a direction only shows where focus is
    const placed = !hadFocus && focused !== null;

    // press-and-hold controls (`data-hold`): A down starts, release (or a lost focus) ends
    if (holding && (!st.down.a || focused !== holding)) { holding.dispatchEvent(new CustomEvent('holdend')); holding = null; }

    // A: activate (nothing focused yet: focus the initial target and activate it — one input from START / RETRY)
    if (st.pressed.a) {
      const target = focused ?? fm.focusInitial();
      if (target?.dataset.hold !== undefined) { holding = target; target.dispatchEvent(new CustomEvent('holdstart')); }
      else if (target) activate(target);
      return;
    }
    if (st.pressed.b) { scope.back?.(); return; }
    if (st.pressed.menu && scope.id === 'pause') { game.pause(false); return; }
    if (st.pressed.x && scope.id === 'turret') { ctx.input.dispatch('upgrade'); return; }
    // hidden shortcut (no panel row since ST-I): Y cycles the target mode, the HUD names the new one
    if (st.pressed.y && scope.id === 'turret') { ctx.input.dispatch('target'); return; }
    if (scope.id === 'fortress' && wasFort && st.triggers.lt > 0.3 && (st.pressed.y || st.pressed.x)) { ctx.input.dispatch(st.pressed.y ? 'fort' : 'flash'); return; } // fort:
    if (st.pressed.lb || st.pressed.rb) { scope.shoulder?.(st.pressed.lb ? -1 : 1, focused); return; }

    for (const d of PAD_DIRS) {
      if (!st.repeat[d] || placed) continue;
      if (focused && (d === 'left' || d === 'right') && stepControl(focused, d === 'left' ? -1 : 1)) break;
      fm.move(d as NavDir);
      break;
    }

    // right stick scrolls long bodies (Arsenal, rivals, settings on short screens)
    const ry = st.axes.ry;
    if (ry !== 0) {
      const r = scope.root();
      const sc = r ? scrollerFor(focused, r) : null;
      if (sc) sc.scrollTop += ry * 900 * dt;
    }
  });

  function activate(n: HTMLElement): void {
    if (n instanceof HTMLInputElement && (n.type === 'range' || n.type === 'text')) return;
    if (n instanceof HTMLSelectElement || n instanceof HTMLTextAreaElement) return;
    n.click();
  }

  // ---- arrow keys in keyboard mode: same spatial moves once focus is inside a menu scope ----
  const ARROWS: Record<string, NavDir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  document.addEventListener('keydown', (e) => {
    const dir = ARROWS[e.key];
    if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const scope = fm.active();
    if (!scope || scope.padOnly) return;
    const t = e.target as HTMLElement | null;
    if (!t || !scope.root()?.contains(t)) return;
    if (t.matches('input, select, textarea') || t.isContentEditable) return;
    fm.sync(false);
    if (fm.move(dir)) { e.preventDefault(); e.stopPropagation(); }
  });

  // ---- test hooks (e2e steam-focus / steam-pad) ----
  if (ctx.params.test) {
    const name = (n: HTMLElement | null) => (n && n !== document.body ? n.dataset.testid ?? n.dataset.act ?? n.getAttribute('aria-label') ?? n.tagName.toLowerCase() : null);
    const live = () => fm.targets(fm.active());
    Object.assign(window.__game as object, {
      /** Open scope, focused control, its index among the scope's targets, and whether it is visible and usable. */
      focusInfo: () => {
        const a = document.activeElement as HTMLElement | null;
        const list = live();
        const i = a ? list.indexOf(a) : -1;
        return { scope: fm.active()?.id ?? null, focused: name(a), index: i, usable: i >= 0 };
      },
      /** Names of the open scope's focus targets (document order). */
      focusTargets: () => live().map(name),
      /** Focus target `i` of the open scope (BFS walks start from each target). */
      focusIndex: (i: number) => { const n = live()[i]; if (n) focusEl(n); return !!n; }, // same focus + reveal as the d-pad
      /** One spatial move in the open scope (the d-pad's engine, synchronously), for fast exhaustive walks. */
      focusMove: (dir: NavDir) => { fm.sync(false); fm.move(dir); },
    });
  }
}

export default { id: 'padnav', order: 160, init } satisfies Feature;

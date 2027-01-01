// Arsenal (roadmap 2.3, PHASE2 §C.3): the capped meta-progression loop.
// - Equipped perks → config layer 'perks' (P2-D's 'challenge' layer overrides with perks: []; Scorched ignores perks
//   inside buildMods). The cosmetic palette → render/palette activePalette.
// - Earn: run end min(20, floor(score / 2500)) (ranked runs only), first medal per cell (bus medal_awarded, P2-B).
//   Feats pay in features/feats.ts, dailies in P2-D — all through grantCores.
// - ARSENAL button in the start screen `meta` slot opens the overlay (never reachable from the over screen).
// - Over screen `rewards` slot: the Cores this run paid, counted up (below the button row; RETRY stays first).
import { t, type MsgId } from '../../ui/i18n';
import type { FeatDef } from '../../sim/data/feats';
import { computeScore, hasWon } from '../../sim/score';
import { registeredMaps } from '../../sim/map';
import type { GameState, PerkId } from '../../sim/types';
import { setActivePalette, type PaletteId } from '../../render/palette';
import { ArsenalView } from '../../ui/arsenal';
import { el } from '../../ui/dom';
import {
  activePerks, buyPerk, buySlot, buyUnlock, equip, medalCores, MUTATOR_ORDER, nextSlotPrice, PERK_ORDER, perkPrice, runCores,
  sanitizeArsenal, setPalette, SLOT_PRICES, UNLOCKS, unequip, unlockedIn, contentListed, listedContent, type ArsenalResult,
} from '../arsenal';
import type { CoresReason } from '../bus';
import { featCores, lifetimeOf } from '../feats';
import type { AppContext, Feature } from '../features';
import { arsenalSlice, grantCores, type ArsenalData } from '../slices/arsenal';
import { dailySlice } from '../slices/daily';
import { featsSlice } from '../slices/feats';
import { medalCell, medalsSlice } from '../slices/medals';
import { isRankedConfig } from './bests';

const REASONS = {
  run: 'reason.run', medal: 'reason.medal', feat: 'reason.feat', daily: 'reason.daily', operation: 'reason.operation',
} as const satisfies Partial<Record<CoresReason, MsgId>>;
type ShownReason = keyof typeof REASONS;

/** featsSlice.progress key holding the Cores a medal cell has paid (idempotent first-medal bonus). */
export const medalPaidKey = (cell: string) => `medalPaid:${cell}`;

/** Something the player can buy right now? (ARSENAL button blip.) */
export function canBuySomething(d: Readonly<ArsenalData>): boolean {
  if (PERK_ORDER.some((id) => !d.perks.includes(id) && perkPrice(id) <= d.cores)) return true;
  const slot = nextSlotPrice(d);
  if (slot !== null && slot <= d.cores) return true;
  return Object.values(UNLOCKS).some((u) => contentListed(u) && !unlockedIn(d, u.id) && u.price <= d.cores);
}

function init(ctx: AppContext): void {
  const { profile, bus, game, params } = ctx;
  const slice = arsenalSlice(profile);
  const feats = featsSlice(profile);
  const medals = medalsSlice(profile);
  // repair a damaged stored ledger (same version, bad data)
  const clean = sanitizeArsenal(slice.get());
  if (JSON.stringify(clean) !== JSON.stringify(slice.get())) slice.replace(clean);

  let newSinceOpen = false;

  // ---- run config + cosmetics ----
  let perksKey = '';
  const syncRun = () => {
    const perks = activePerks(slice.get());
    const key = perks.join(',');
    if (key === perksKey) return;
    perksKey = key;
    game.setConfigLayer('perks', perks.length ? { perks } : null);
  };
  syncRun();
  setActivePalette(slice.get().palette);

  // ---- earn: run end (endless: the later fall tops up to the larger score) ----
  let runPaid = 0;
  let runRanked = false;
  const payRun = (s: Readonly<GameState>) => {
    if (!runRanked) return;
    const owed = runCores(computeScore(s as GameState).score) - runPaid;
    if (owed > 0 && grantCores(profile, bus, owed, 'run')) runPaid += owed;
  };
  bus.on('run_start', (e) => {
    runPaid = 0;
    runRanked = isRankedConfig(e.config) && !params.autoplay;
  });
  bus.on('run_end', (e) => payRun(e.state));
  ctx.onSimEvents((events, s) => {
    if (game.replaying) return; // P4-C: playback never pays
    if (s.phase === 'lost' && hasWon(s) && events.some((ev) => ev.t === 'gameOver' && !ev.won)) payRun(s);
  });

  // ---- earn: first medal per cell ----
  bus.on('medal_awarded', (e) => {
    const key = medalPaidKey(e.cell);
    const owed = medalCores(e.medal, feats.get().progress[key] ?? 0);
    if (owed > 0 && grantCores(profile, bus, owed, 'medal')) feats.update((f) => { f.progress[key] = (f.progress[key] ?? 0) + owed; });
  });

  // ---- over screen: Cores this run ----
  const rewards = el('div', { class: 'rewards-cores hidden', 'data-testid': 'rewards-cores', 'aria-live': 'polite' });
  ctx.screens.over.slot('rewards').append(rewards);
  let tally: Partial<Record<CoresReason, number>> = {};
  let shownTotal = 0;
  let countRaf = 0;
  const reduced = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || ctx.settings.get().flash === 'reduced';
  const renderRewards = () => {
    const total = Object.values(tally).reduce((a, b) => a + (b ?? 0), 0);
    rewards.classList.toggle('hidden', total <= 0);
    if (total <= 0) { rewards.replaceChildren(); return; }
    const totalEl = el('div', { class: 'rc-total' });
    const n = el('span', { class: 'num', 'data-testid': 'rewards-cores-total' });
    totalEl.append(el('i', { class: 'ars-core lg', 'aria-hidden': 'true' }), el('span', {}, '+'), n, el('small', {}, t('cores')));
    const lines = (Object.keys(REASONS) as ShownReason[]).filter((r) => (tally[r] ?? 0) > 0)
      .map((r, i) => {
        const line = el('span', { class: 'rc-line' }, `${t(REASONS[r])} `);
        line.append(el('b', { class: 'num' }, `+${tally[r]}`));
        line.style.animationDelay = `${120 + i * 110}ms`;
        return line;
      });
    rewards.replaceChildren(totalEl, ...lines);
    rewards.classList.remove('pop');
    void rewards.offsetWidth;
    rewards.classList.add('pop');
    cancelAnimationFrame(countRaf);
    const from = shownTotal;
    shownTotal = total;
    if (reduced() || from === total) { n.textContent = String(total); return; }
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 600);
      n.textContent = String(Math.round(from + (total - from) * (1 - (1 - k) ** 3)));
      if (k < 1) countRaf = requestAnimationFrame(tick);
    };
    n.textContent = String(from);
    countRaf = requestAnimationFrame(tick);
  };
  bus.on('run_start', () => { tally = {}; shownTotal = 0; renderRewards(); });
  // every run-end payment (run, medal, feats, daily) happens while the run is over, whoever's handler pays it
  bus.on('cores_changed', (e) => {
    if (e.delta > 0) newSinceOpen = true;
    syncButton();
    const over = game.state.phase === 'won' || game.state.phase === 'lost';
    if (!over || e.delta <= 0 || !(e.reason in REASONS)) return;
    tally[e.reason] = (tally[e.reason] ?? 0) + e.delta;
    renderRewards();
  });

  // ---- ARSENAL button + overlay ----
  const openBtn = el('button', { class: 'ghost ars-open', 'data-testid': 'arsenal-open', 'aria-haspopup': 'dialog' });
  const openN = el('span', { class: 'ars-open-n num', 'data-testid': 'arsenal-open-cores' });
  openBtn.append(el('span', {}, t('arsenal.title')), el('i', { class: 'ars-core', 'aria-hidden': 'true' }), openN);
  const syncButton = () => {
    const d = slice.get();
    openN.textContent = String(d.cores);
    openBtn.classList.toggle('new', newSinceOpen && canBuySomething(d));
    openBtn.setAttribute('aria-label', `${t('arsenal.title')}, ${d.cores} ${t('cores')}`);
  };
  syncButton();
  ctx.screens.start.slot('meta').prepend(openBtn);

  const sound = (k: 'buy' | 'deny' | 'click') => ctx.audio.ui(k === 'buy' ? 'upgrade' : k === 'deny' ? 'deny' : 'click');
  const featProgress = (f: FeatDef): [number, number] | null => {
    if (!f.progress) return null;
    const c = profile.snapshot().slices.counters?.d as { runs?: number; wins?: number; daysPlayed?: number } | undefined;
    const life = lifetimeOf(feats.get().progress);
    return f.progress({ runs: c?.runs ?? 0, wins: c?.wins ?? 0, days: c?.daysPlayed ?? 0, ...life, streak: dailySlice(profile).get().streak });
  };
  const view = new ArsenalView({
    ledger: () => slice.get(),
    perkOrder: PERK_ORDER,
    mutators: MUTATOR_ORDER,
    slotPrices: SLOT_PRICES,
    unlockPrice: (id) => UNLOCKS[id]?.price ?? 0,
    isUnlocked: (id) => unlockedIn(slice.get(), id),
    featUnlocked: (id) => id in feats.get().unlocked,
    featProgress,
    featCores,
    maps: registeredMaps,
    content: listedContent,
    medal: (map, len, dif) => medals.get().cells[medalCell(map, len, dif)] ?? null,
    buyPerk: (id) => buyPerk(profile, bus, id),
    toggleEquip: (id: PerkId): ArsenalResult => (slice.get().equipped.includes(id) ? unequip(profile, id) : equip(profile, id)),
    buySlot: () => buySlot(profile, bus),
    buyUnlock: (id) => {
      const r = buyUnlock(profile, bus, id);
      if (r.ok && UNLOCKS[id]?.kind === 'palette') setPalette(profile, id as PaletteId); // wear it at once
      return r;
    },
    setPalette: (id) => setPalette(profile, id),
    sound,
    onClose: () => close(),
  });
  ctx.overlay.append(view.root);

  slice.subscribe(() => {
    syncRun();
    setActivePalette(slice.get().palette);
    syncButton();
    if (open) view.render();
  });
  feats.subscribe(() => { if (open) view.render(); });
  medals.subscribe(() => { if (open) view.render(); });

  let open: { trigger: HTMLElement; inerted: HTMLElement[] } | null = null;
  // While open, no key reaches the game: keys inside the panel are stopped when they bubble out of it (so the tab
  // arrows and native button keys still work); keys aimed elsewhere are stopped here, in the capture phase.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (!(e.target instanceof Node && view.root.contains(e.target))) e.stopPropagation();
  };
  view.root.addEventListener('keydown', (e) => e.stopPropagation());
  function close(): void {
    if (!open) return;
    const { trigger, inerted } = open;
    open = null;
    window.removeEventListener('keydown', onKey, true);
    for (const n of inerted) n.inert = false;
    view.setVisible(false);
    trigger.focus();
  }
  openBtn.addEventListener('click', () => {
    if (open) return;
    const inerted = [ctx.hudRoot, ...(Array.from(ctx.overlay.children) as HTMLElement[]).filter((n) => n !== view.root && !n.classList.contains('toasts'))];
    for (const n of inerted) n.inert = true;
    open = { trigger: openBtn, inerted };
    window.addEventListener('keydown', onKey, true);
    newSinceOpen = false;
    syncButton();
    view.setVisible(true);
    view.focus();
    bus.emit({ e: 'screen', id: 'arsenal' });
  });
  // the start screen went away (run started): close with it
  ctx.onFrame(() => { if (open && ctx.screens.start.root.classList.contains('hidden')) close(); });

  // ---- test hook (PHASE2 §C.3.5) ----
  if (params.test) {
    (window.__game as unknown as { grantCores(n: number): boolean }).grantCores = (n: number) => grantCores(profile, bus, n, 'test');
  }
}

export default { id: 'arsenal', order: 120, init } satisfies Feature;

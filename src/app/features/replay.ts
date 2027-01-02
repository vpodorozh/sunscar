// Verified replays and Rivals (roadmap 4.3, PHASE4 §P4-C).
// - A `#r=` link hash is decoded (untrusted: bounded and validated in replayCode.ts), re-simulated headlessly in a
//   Worker, and the claim compared: VERIFIED, or UNVERIFIED (a cross-engine difference is never called "fake").
// - The card on the start screen (`daily` slot) then offers WATCH (playback at ×4 with the real renderer; nothing
//   reaches the bus or the profile) or BEAT IT (the same seed and options as a challenge run, perks off).
// - RELEASE_REVIEW_1 B2: the board takes a pasted link or code (IMPORT / PASTE), so builds that cannot open links
//   (Steam) load replays and challenges too. Parsing is strict (importCode.ts); the replay is validated as above.
// - A verified result is stored in the `rivals` slice (per daily / per map, cap 50); the RIVALS button in the start
//   `meta` slot opens the board.
// - CAMPAIGN §4.5: a mission replay is verified with its stars (recomputed from the re-simulated state) and shows them
//   on the card ("VERIFIED · ★★☆"); BEAT IT plays that mission. Mission results stay off the Rivals map boards (a
//   mission is not a map cell, and a run code cannot describe it).
import { missionConfig } from '../../sim/mission';
import { SIM_VERSION, type Replay, type ReplayConfig, type VerifyResult } from '../../sim/replay';
import type { GameConfig } from '../../sim/types';
import { t } from '../../ui/i18n';
import { Flag } from '../../ui/dom';
import { RivalsBoard, rivalsButton } from '../../ui/rivals';
import { ReplayPanel, WatchBar, type ReplayStatus } from '../../ui/watch';
import type { AppContext, Feature } from '../features';
import { importChallenge } from './challenge';
import { parseImport } from '../importCode';
import { checkDaily, checkOperation, decodeReplay, replayFromHash, replayId } from '../replayCode';
import { weekOfIndex, weeklyOperation } from '../rotation';
import { decode, encode } from '../runCode';
import { addRival, rivalKey, rivalsSlice } from '../slices/rivals';
import { verifyWithStars, type VerifyOutcome } from '../verifyStars';

/** Playback speed for WATCH. */
export const WATCH_SPEED = 4;
/** A verification that takes longer than this is abandoned (UNVERIFIED). */
const VERIFY_TIMEOUT_MS = 60_000;

/** Re-simulate in a Worker; falls back to the main thread when Workers are unavailable or fail to load. */
export function verifyAsync(replay: Replay): Promise<VerifyOutcome> {
  const inline = () => new Promise<VerifyOutcome>((resolve) => setTimeout(() => resolve(verifyWithStars(replay)), 0));
  if (typeof Worker !== 'function') return inline();
  return new Promise<VerifyOutcome>((resolve) => {
    let w: Worker;
    try {
      w = new Worker(new URL('../replayWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      void inline().then(resolve);
      return;
    }
    let settled = false;
    const finish = (r: VerifyOutcome | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      w.terminate();
      if (r) resolve(r);
      else void inline().then(resolve);
    };
    const timer = setTimeout(() => { settled = true; w.terminate(); resolve({ status: 'mismatch' }); }, VERIFY_TIMEOUT_MS);
    w.onmessage = (e: MessageEvent) => finish(cleanResult(e.data));
    w.onerror = (e) => { e.preventDefault(); finish(null); };
    w.postMessage(replay);
  });
}

const STATUSES = new Set(['verified', 'mismatch', 'older', 'newer', 'invalid']);
const bounded = (v: unknown, max = 2_000_000_000): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined;

/** The worker's reply is only trusted as far as its shape. */
export function cleanResult(v: unknown): VerifyOutcome {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const status = typeof o.status === 'string' && STATUSES.has(o.status) ? (o.status as VerifyResult['status']) : 'mismatch';
  const stars = bounded(o.stars, 3) as VerifyOutcome['stars'];
  return {
    ...(stars !== undefined && status === 'verified' ? { stars } : {}),
    status,
    score: bounded(o.score),
    wave: bounded(o.wave, 100_000),
    won: o.won === true,
    grade: typeof o.grade === 'string' && /^[A-Z][+-]?$/.test(o.grade) ? o.grade : undefined,
  };
}

const statusOf = (v: VerifyResult): ReplayStatus =>
  v.status === 'verified' ? 'verified' : v.status === 'older' ? 'older' : v.status === 'newer' ? 'newer' : v.status === 'invalid' ? 'unreadable' : 'mismatch';

/**
 * The challenge layer for BEAT IT: the replay's seed and options, perks off (as a `?c=` challenge). A replay bound to
 * a Weekly Operation (`operation` passed only after checkOperation said 'ok') replays that week's operation itself.
 */
export function beatLayer(c: ReplayConfig, operation = false): Partial<GameConfig> {
  if (c.mission !== undefined) return { ...missionConfig(c.mission), perks: undefined }; // the mission itself (validated)
  if (operation && c.operation !== undefined) return operationLayer(c.operation, c.difficulty);
  return { map: c.map ?? 'scar', mapSeed: c.mapSeed, length: c.length ?? 'siege', difficulty: c.difficulty ?? 'veteran', mutators: [...(c.mutators ?? [])], seed: c.seed, perks: [] };
}

/** That week's operation, at the card's difficulty (Veteran unless Scorched). */
export function operationLayer(week: number, difficulty: GameConfig['difficulty']): Partial<GameConfig> {
  return { ...weeklyOperation(weekOfIndex(week)), difficulty: difficulty === 'scorched' ? 'scorched' : 'veteran' };
}

function init(ctx: AppContext): void {
  const { game, profile } = ctx;
  const rivals = rivalsSlice(profile);

  const startRun = (layer: Partial<GameConfig>) => {
    if (game.replaying) game.stopPlayback();
    game.setConfigLayer('challenge', layer);
    ctx.audio.resume();
    if (game.state.phase === 'menu') game.start();
    else game.newRun();
  };

  // ---- RIVALS board (start `meta` slot) ----
  const openBtn = rivalsButton();
  ctx.screens.start.slot('meta').append(openBtn);
  let open: { inerted: HTMLElement[] } | null = null;
  let importCode: (input: string) => boolean = () => false;
  const board = new RivalsBoard({
    onClose: () => close(),
    onImport: (input) => {
      if (!importCode(input)) return false;
      close();
      return true;
    },
    onBeat: (e) => {
      if (e.key.startsWith('op:')) { close(); startRun(operationLayer(Number(e.key.slice(3)), e.difficulty)); return; }
      const spec = decode(e.code);
      if (!spec) return;
      close();
      const { target: _target, ...run } = spec;
      startRun({ ...run, perks: [] });
    },
  });
  ctx.overlay.append(board.root);
  rivals.subscribe((d) => { if (open) board.render(d); });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (!(e.target instanceof Node && board.root.contains(e.target))) e.stopPropagation();
  };
  board.root.addEventListener('keydown', (e) => e.stopPropagation()); // keys inside the board never reach the game
  function close(): void {
    if (!open) return;
    const { inerted } = open;
    open = null;
    window.removeEventListener('keydown', onKey, true);
    for (const n of inerted) n.inert = false;
    board.setVisible(false);
    openBtn.focus();
  }
  openBtn.addEventListener('click', () => {
    if (open) return;
    // render first: a render error must never leave the rest of the UI inert
    board.render(rivals.get());
    const inerted = [ctx.hudRoot, ...(Array.from(ctx.overlay.children) as HTMLElement[]).filter((n) => n !== board.root && !n.classList.contains('toasts'))];
    for (const n of inerted) n.inert = true;
    open = { inerted };
    window.addEventListener('keydown', onKey, true);
    board.setVisible(true);
    board.focus();
    ctx.bus.emit({ e: 'screen', id: 'rivals' });
  });

  // ---- playback chrome ----
  let restoreSpeed: number | null = null;
  const bar = new WatchBar(ctx.overlay, () => game.stopPlayback()); // above the screens: EXIT stays reachable on the over screen
  const replayingFlag = new Flag(ctx.overlay, 'replaying');
  ctx.onFrame(() => {
    if (open && ctx.screens.start.root.classList.contains('hidden')) close();
    const on = game.replaying;
    replayingFlag.set(on);
    bar.update(on, game.loop.speed);
    if (!on && restoreSpeed !== null) { game.setSpeed(restoreSpeed); restoreSpeed = null; }
  });

  // ---- a replay: the `#r=` link the page opened with, or a code pasted into RIVALS (B2) ----
  let replay: Replay | null = null;
  let boundOp = false;
  let panel: ReplayPanel | null = null;
  let job = 0;
  const makePanel = () => new ReplayPanel(
    () => {
      if (!replay || replay.simVersion !== SIM_VERSION) return;
      if (restoreSpeed === null) restoreSpeed = game.loop.speed;
      ctx.audio.resume();
      game.startPlayback(replay);
      game.setSpeed(WATCH_SPEED);
    },
    () => { if (replay) startRun(beatLayer(replay.config, boundOp)); },
  );

  function load(text: string): void {
    const mine = ++job;
    replay = null;
    boundOp = false;
    const fresh = makePanel();
    if (panel) panel.root.replaceWith(fresh.root);
    else ctx.screens.start.slot('daily').append(fresh.root);
    const p = panel = fresh;
    const stale = () => mine !== job;
    void (async () => {
      const r = await decodeReplay(text);
      if (stale()) return;
      if (typeof r === 'string') { p.setStatus(r === 'unsupported' ? 'unsupported' : 'unreadable'); return; }
      replay = r;
      const c = r.config;
      const map = c.map ?? 'scar';
      const length = c.length ?? 'siege';
      const difficulty = c.difficulty ?? 'veteran';
      const mutators = c.mutators ?? [];
      const perks = c.perks ?? [];
      // a "daily" replay must be exactly that day's daily (and not from the future); else no daily label, UNVERIFIED
      const daily = checkDaily(c, Date.now());
      // likewise an "operation" replay must be exactly that week's operation (rule included), not from a future week
      const op = checkOperation(c, Date.now());
      boundOp = op === 'ok';
      p.setInfo({
        map, mapSeed: c.mapSeed, length, difficulty, mutators, perks, score: r.claim.score, daily: daily === 'ok' ? c.daily : undefined,
        operation: boundOp ? weekOfIndex(c.operation!) : undefined,
        mission: c.mission !== undefined ? t(`mission.${c.mission}`) : undefined,
      });
      p.setButtons(false, true);
      if (r.simVersion !== SIM_VERSION) { p.setStatus(r.simVersion < SIM_VERSION ? 'older' : 'newer'); return; }
      if (daily === 'mismatch' || daily === 'future') { p.setStatus('daily'); p.setButtons(true, true); return; }
      if (op === 'mismatch' || op === 'future') { p.setStatus('operation'); p.setButtons(true, true); return; }
      p.setStatus('verifying');
      const v = await verifyAsync(r);
      if (stale()) return;
      p.setStatus(statusOf(v), v.wave, v.stars);
      p.setButtons(true, true);
      if (v.status !== 'verified' || c.mission !== undefined) return;
      rivals.update((d) => {
        const next = addRival(d, {
          id: replayId(text), key: rivalKey(map, c.daily, boundOp ? c.operation : undefined), map, length, difficulty, mutators: [...mutators],
          perks: c.daily !== undefined || boundOp ? [] : [...perks],
          score: r.claim.score, grade: v.grade ?? 'D', wave: v.wave ?? 0, won: v.won === true, at: Date.now(),
          code: encode({ map, mapSeed: c.mapSeed, length, difficulty, mutators: [...mutators], seed: c.seed, target: r.claim.score }),
        });
        d.entries = next.entries;
      });
      p.setAdded(true);
    })().catch((err: unknown) => {
      if (!stale()) p.setStatus('unreadable');
      ctx.errors.push(`replay: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /** RIVALS import (B2): a replay loads into the start-screen card, a run code becomes the challenge. */
  importCode = (input: string): boolean => {
    const got = parseImport(input);
    if (!got || game.state.phase !== 'menu' || game.replaying) return false;
    if (got.kind === 'challenge') return importChallenge(ctx, got.code);
    load(got.text);
    return true;
  };

  const text = typeof location === 'undefined' ? null : replayFromHash(location.hash);
  if (text) load(text);
}

export default { id: 'replay', order: 108, init } satisfies Feature;

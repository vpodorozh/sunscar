// Autosave and resume (roadmap 1.5, PHASE1 §A.3–A.4). The run is snapshotted into the `run` profile slice whenever a
// wave clears; the start screen then offers CONTINUE · WAVE N above START. A run that ends, or a RETRY, clears it.
//
// Deviation from the plan's "only in a clean inter-wave gap": with an 18 s timer that starts at the last spawn, the
// next wave is almost always marching before the previous one is dead (greedy bot, seeds 1–5: no clean gap after
// wave 3), so a gap-only save would never fire in a real run. We save at every wave clear; serialize() round-trips
// live enemies, spawners and projectiles exactly (tests/unit/serialize.test.ts). A save taken mid-combat resumes
// paused, so the player gets a beat to read the field; a clean-gap save resumes straight into the countdown.
//
// A campaign mission saves and resumes like any run (CAMPAIGN §1.5); the detail line names the mission.
//
// Saving is off for ?autoplay, and for ?test unless the URL also carries resume=1 (e2e opt-in).
import { t } from '../../ui/i18n';
import { deserialize, serialize } from '../../sim/serialize';
import type { GameState } from '../../sim/types';
import { el } from '../../ui/dom';
import { formatScore } from '../../ui/scoreCard';
import type { AppContext, Feature } from '../features';
import type { Profile, Slice } from '../profile';
import { runKey } from './bests';

/** 'run' slice v1: the autosave, or null. */
export interface RunSave { v: 1; savedAt: number; wave: number; runKey: string; state: string /* serialize(s) */ }
export const RUN_VERSION = 1;

export function isRunSave(v: unknown): v is RunSave {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return r.v === 1 && typeof r.savedAt === 'number' && typeof r.wave === 'number' && typeof r.runKey === 'string' && typeof r.state === 'string';
}

const runSlices = new WeakMap<Profile, Slice<RunSave | null>>();

/** The `run` slice of this profile, defined on first use (safe to call from any feature, in any order). */
export function defineRun(ctx: Pick<AppContext, 'profile'>): Slice<RunSave | null> {
  let slice = runSlices.get(ctx.profile);
  if (!slice) {
    slice = ctx.profile.defineSlice<RunSave | null>({ key: 'run', version: RUN_VERSION, defaults: () => null });
    runSlices.set(ctx.profile, slice);
  }
  return slice;
}

/**
 * Read accessor for other features (P1-B onboarding): true when the profile holds an autosave that CONTINUE would
 * actually offer (well-formed, deserializes, unfinished run).
 */
export function hasResumableRun(ctx: Pick<AppContext, 'profile'>): boolean {
  const save = defineRun(ctx).get();
  if (!isRunSave(save)) return false;
  const s = deserialize(save.state);
  return !!s && canSave(s);
}

/** Whether this state is worth saving: an unfinished run (phase 'playing'). */
export function canSave(s: Readonly<GameState>): boolean {
  return s.phase === 'playing' && !s.gameOverEmitted;
}

/** A clean inter-wave gap: nothing on the field, timer running. */
export function isCleanGap(s: Readonly<GameState>): boolean {
  return s.phase === 'playing' && s.enemies.length === 0 && s.spawners.length === 0 && s.projectiles.length === 0 && s.countdown >= 0;
}

export function makeSave(s: GameState, now: number): RunSave {
  return { v: 1, savedAt: now, wave: s.wave, runKey: runKey(s.config), state: serialize(s) };
}

/** Saving enabled for these params / URL? */
export function savingEnabled(params: { autoplay: boolean; test: boolean }, search: string): boolean {
  if (params.autoplay) return false;
  if (!params.test) return true;
  const v = new URLSearchParams(search).get('resume');
  return v !== null && v !== '0' && v !== 'false';
}

function init(ctx: AppContext): void {
  const { game } = ctx;
  const run = defineRun(ctx);
  if (run.get() !== null && !isRunSave(run.get())) run.replace(null);
  const enabled = savingEnabled(ctx.params, typeof location === 'undefined' ? '' : location.search);

  // ---- save / clear ----
  ctx.bus.on('wave_clear', () => {
    const s = game.state;
    if (!enabled || !canSave(s)) return;
    try { run.replace(makeSave(s, Date.now())); } catch (err) {
      ctx.errors.push(`resume: save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  const clear = () => { if (run.get() !== null) run.replace(null); };
  ctx.bus.on('run_end', clear);
  ctx.bus.on('retry', clear);
  // endless after a victory falls without a run_end
  ctx.onSimEvents((events) => { if (game.replaying) return; if (events.some((e) => e.t === 'gameOver')) clear(); }); // P4-C: playback never touches the save

  // ---- CONTINUE button (start screen `resume` slot) ----
  const startRoot = ctx.screens.start.root;
  const box = el('div', { class: 'resume-run' });
  const btn = el('button', { class: 'big', 'data-testid': 'continue-run' });
  const detail = el('div', { class: 'micro num', 'data-testid': 'continue-detail' });
  box.append(btn, detail);
  ctx.screens.start.slot('resume').append(box);

  /** Parsed save, cached per stored string (deserialize once per save, not per render). */
  let cache: { str: string; s: GameState | null } | null = null;
  const parsed = (save: RunSave): GameState | null => {
    if (cache?.str !== save.state) cache = { str: save.state, s: deserialize(save.state) };
    return cache.s;
  };

  const render = () => {
    const save = run.get();
    let s: GameState | null = null;
    if (save) {
      s = parsed(save);
      if (!s || !canSave(s)) { run.replace(null); return; } // stale or foreign save: dropped silently (re-renders)
    }
    const show = !!s && game.state.phase === 'menu';
    box.classList.toggle('hidden', !show);
    startRoot.classList.toggle('has-resume', show);
    if (show && s && save) {
      btn.textContent = t('resume.continue', { n: save.wave });
      const d = t('resume.detail', { core: s.coreHp, money: formatScore(s.money) });
      // CAMPAIGN §1.5: a mission save resumes as that mission (the state carries config.mission and s.mission;
      // features/campaign.ts keeps its RETRY a mission)
      detail.textContent = s.mission ? `${t(`mission.${s.mission.id}`)} · ${d}` : d;
    }
  };

  btn.addEventListener('click', () => {
    const save = run.get();
    const s = save ? deserialize(save.state) : null; // fresh copy: the cached one stays pristine
    if (!s || !canSave(s)) { run.replace(null); return; }
    ctx.audio.resume();
    game.replaceState(s);
    if (!isCleanGap(s)) game.pause(true);
  });

  run.subscribe(render);
  ctx.bus.on('run_start', render);
  // B1: MENU returns to the start screen without a reload; CONTINUE reappears with it
  let wasMenu = game.state.phase === 'menu';
  ctx.onFrame(() => {
    const menu = game.state.phase === 'menu';
    if (menu !== wasMenu) { wasMenu = menu; if (menu) render(); }
  });
  render();
}

export default { id: 'resume', order: 110, init } satisfies Feature;

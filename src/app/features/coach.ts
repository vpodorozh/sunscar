// Onboarding by play (roadmap 1.4, PHASE1 P1-B). No modal, no text block, skippable by ignoring it:
// - first run: the sim opening (3 s countdown, two free turrets, a dense swarm) plus a HOLD/CLICK TO FIRE ground ring
//   that goes away with the first cannon shot;
// - then three one-time ghost prompts, each dismissed by doing the thing: build on a glowing pad, upgrade when
//   affordable, Orbital on a cluster. A prompt auto-hides after 8 s and may come back once later.
// The coach stays out of scripted sessions (`?test`, seeded/tuned URLs, autoplay) unless `?coach=1`; `?coach=0` turns
// it off entirely. URL flags are read locally (PHASE1: P1-B adds nothing to params.ts).
import { botPlan, densestCluster } from '../../sim/bot';
import { TURRET_TYPES } from '../../sim/data/turrets';
import { buildCost, upgradeCost } from '../../sim/economy';
import type { GameEvent, GameState } from '../../sim/types';
import { CoachLayer, type GhostId, type Point } from '../../ui/coach';
import type { AppContext, Feature } from '../features';
import type { Params } from '../params';
import { flags } from '../profile';
import { hasAnyBest } from './bests';
import { hasResumableRun } from './resume';

export interface CoachDone { hold: boolean; build: boolean; upgrade: boolean; orbital: boolean }
export interface CoachData { v: 1; done: CoachDone }

/** Prompt timing (seconds of sim time) and thresholds. */
export const COACH = {
  /** A prompt hides itself after this long… */
  showFor: 8,
  /** …and may come back once, no sooner than this after it hid. */
  reshowAfter: 30,
  maxShows: 2,
  /** Orbital prompt: at least this many enemies inside one Orbital radius. */
  orbitalCluster: 6,
  /** The cluster search is O(n²): run it at this interval (s). */
  clusterEvery: 0.25,
  /** `firstRunDone` is set on run_end or when this wave clears, whichever first. */
  firstRunDoneWave: 3,
  /** Ground point for the fire ring: where lanes A and B merge in front of the pads (open ground, no pad nearby). */
  ring: { x: 8, z: 0 },
};

type Prompt = Exclude<GhostId, 'hold'>;
const PROMPTS: Prompt[] = ['orbital', 'build', 'upgrade'];

/** Sessions that are scripted or reproduce a specific run do not get the coach (or the opening) by default. */
export function coachMode(params: Params, search: string): { prompts: boolean; opening: boolean } {
  const q = new URLSearchParams(search);
  const v = q.get('coach');
  if (v === '0') return { prompts: false, opening: false };
  if (v === '1') return { prompts: true, opening: true };
  const scripted = params.test || params.autoplay || params.autostart;
  const tuned = params.seedGiven || params.wave !== null || params.money !== null || params.god
    // phase-2 run options / shared runs reproduce a specific run: no opening (its free turrets would change it)
    || params.code !== null || params.daily !== null || params.map !== null || params.length !== null
    || params.difficulty !== null || params.mutators.length > 0;
  return { prompts: !scripted, opening: !scripted && !tuned };
}

/**
 * A returning player never gets the opening: an autosave to CONTINUE (P1-A `run` slice) wins over it, and a stored
 * best means a run was already played to the end on this profile.
 */
export function isReturningPlayer(ctx: Pick<AppContext, 'profile'>): boolean {
  return hasResumableRun(ctx) || hasAnyBest(ctx);
}

function cheapestTurret(s: GameState): number {
  let c = Infinity;
  for (const t of TURRET_TYPES) c = Math.min(c, buildCost(s, t));
  return c;
}

function init(ctx: AppContext): void {
  const { game, rig, pads, params, profile } = ctx;
  const mode = coachMode(params, location.search);
  const coach = profile.defineSlice<CoachData>({
    key: 'coach',
    version: 1,
    defaults: () => ({ v: 1, done: { hold: false, build: false, upgrade: false, orbital: false } }),
  });
  if (!mode.prompts) return;

  // First visit: the next START plays the opening.
  if (mode.opening && !flags.get().firstRunDone) {
    if (isReturningPlayer(ctx)) flags.update((f) => { f.firstRunDone = true; });
    else game.setNextRunConfig({ opening: 'firstRun' });
  }

  const layer = new CoachLayer(ctx.hudRoot);
  const orbBtn = ctx.hudRoot.querySelector<HTMLElement>('[data-testid="ability-orbital"]');
  const markDone = (k: keyof CoachDone) => {
    if (!coach.get().done[k]) coach.update((c) => { c.done[k] = true; });
  };
  const firstRunDone = () => {
    if (!flags.get().firstRunDone) flags.update((f) => { f.firstRunDone = true; });
  };

  // per-run state (reset when the sim state object changes: retry, new run, resume)
  let runState: GameState | null = null;
  let ringDismissed = false;
  const shows: Record<Prompt, number> = { orbital: 0, build: 0, upgrade: 0 };
  const hiddenAt: Record<Prompt, number> = { orbital: -Infinity, build: -Infinity, upgrade: -Infinity };
  let active: Prompt | null = null;
  let activeSince = 0;
  let clusterT = 0;
  let cluster: { x: number; z: number } | null = null;
  const pt: Point = { x: 0, y: 0 };
  const ghost = (p: Prompt) => (p === 'build' ? layer.build : p === 'upgrade' ? layer.upgrade : layer.orbital);

  const resetRun = (s: GameState) => {
    runState = s;
    ringDismissed = false;
    active = null;
    cluster = null;
    pads.setHint(null);
  };

  const hide = (s: GameState) => {
    if (active) hiddenAt[active] = s.time;
    active = null;
    pads.setHint(null);
    orbBtn?.classList.remove('coach-pulse');
  };

  ctx.bus.on('run_end', () => firstRunDone());
  ctx.bus.on('wave_clear', (e) => { if (e.wave >= COACH.firstRunDoneWave) firstRunDone(); });

  ctx.onSimEvents((events: readonly GameEvent[], s: GameState) => {
    if (game.replaying) return; // P4-C: playback never marks coach steps done
    for (const e of events) {
      if (e.t === 'cannonFire') { ringDismissed = true; markDone('hold'); }
      else if (e.t === 'build') { markDone('build'); if (active === 'build') hide(s); }
      else if (e.t === 'upgrade') { markDone('upgrade'); if (active === 'upgrade') hide(s); }
      else if (e.t === 'orbitalCast') { markDone('orbital'); if (active === 'orbital') hide(s); }
    }
  });

  /** Where a prompt would point right now, or null when its condition does not hold. */
  const target = (p: Prompt, s: GameState): Point | null => {
    if (p === 'build') {
      if (s.stats.wavesCleared < 1 || s.money < cheapestTurret(s)) return null;
      for (const [padId] of botPlan(s)) {
        const pad = s.pads[padId];
        if (pad && pad.turretId === null) return rig.project(pad.x, 0.35, pad.z, pt) ? (pads.setHint(padId), { ...pt }) : null;
      }
      return null;
    }
    if (p === 'upgrade') {
      for (const t of s.turrets) {
        const c = upgradeCost(s, t);
        if (c !== null && c <= s.money) return rig.project(t.x, 2.6, t.z, pt) ? { ...pt } : null;
      }
      return null;
    }
    const o = s.abilities.orbital;
    if (o.cd > 0 || o.pending || !cluster) return null;
    return rig.project(cluster.x, 0, cluster.z, pt) ? { ...pt } : null;
  };

  ctx.onFrame((realDt) => {
    const s = game.state;
    if (game.replaying) { layer.hideAll(); orbBtn?.classList.remove('coach-pulse'); return; }
    if (s !== runState) resetRun(s);
    const live = (s.phase === 'countdown' || s.phase === 'playing') && !game.loop.paused;
    if (!live) { layer.hideAll(); orbBtn?.classList.remove('coach-pulse'); return; }

    // the fire ring: opening run, countdown + wave 1, until the first cannon shot
    const ringOn = s.config.opening === 'firstRun' && !ringDismissed && s.wave <= 1 && s.stats.wavesCleared === 0;
    if (ringOn) {
      layer.setHoldLabel(document.documentElement.dataset.input === 'touch');
      layer.hold.set(rig.project(COACH.ring.x, 0, COACH.ring.z, pt) ? pt : null);
    } else layer.hold.set(null);

    // cluster search for the Orbital prompt, throttled
    clusterT -= realDt;
    if (clusterT <= 0) {
      clusterT = COACH.clusterEvery;
      const skip = coach.get().done.orbital || shows.orbital >= COACH.maxShows;
      const c = !skip && s.abilities.orbital.cd <= 0 ? densestCluster(s) : null;
      cluster = c && c.n >= COACH.orbitalCluster ? { x: c.x, z: c.z } : null;
    }

    const done = coach.get().done;
    // current prompt: keep it while its condition holds and it has time left
    if (active) {
      const at = s.time - activeSince > COACH.showFor ? null : target(active, s);
      if (!at) hide(s);
      else {
        ghost(active).set(at);
      }
    }
    // pick a new one (one at a time, never over the fire ring)
    if (!active && !ringOn) {
      for (const p of PROMPTS) {
        if (done[p] || shows[p] >= COACH.maxShows || s.time - hiddenAt[p] < COACH.reshowAfter) continue;
        const at = target(p, s);
        if (!at) continue;
        active = p;
        activeSince = s.time;
        shows[p]++;
        ghost(p).set(at);
        if (p === 'orbital') orbBtn?.classList.add('coach-pulse');
        break;
      }
      if (!active) pads.setHint(null);
    }
    for (const p of PROMPTS) if (p !== active) ghost(p).set(null);
  });
}

export default { id: 'coach', order: 200, init } satisfies Feature;

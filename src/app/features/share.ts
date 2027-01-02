// Share button on the over screen (roadmap 2.7, PHASE2 §D.3): slot `share`, after RETRY in tab order.
// P4-C: when the run is recordable, the link also carries the verified-replay hash (`#r=`), encoded when the run ends
// (compression is async; the click handler must stay synchronous for the share APIs' user activation). A link over
// REPLAY_CAP, a browser without CompressionStream, or a claim that no longer matches the state → plain `?c=` link.
// CAMPAIGN §1.5: a mission run shares its name and stars and links the bare page with the replay hash (no `?c=` form).
import { MISSIONS } from '../../sim/data/missions';
import { mapOf } from '../../sim/map';
import { missionStars } from '../../sim/mission';
import { computeScore, type Grade } from '../../sim/score';
import type { GameState } from '../../sim/types';
import { ShareCard } from '../../ui/shareCard';
import type { AppContext, Feature } from '../features';
import { portal } from '../portal';
import { dayOfIndex, weekOfIndex } from '../rotation';
import { encodeReplay } from '../replayCode';
import { encode } from '../runCode';
import { deliver, pageUrl, shareBase, shareText, shareUrl, type ShareEnv } from '../share';
import { dailySlice } from '../slices/daily';
import { SIM_VERSION, claimOf, replayConfigOf, type ReplayClaim } from '../../sim/replay';

function shareEnv(): ShareEnv {
  const env: ShareEnv = {};
  if (typeof navigator.share === 'function') env.share = (d) => navigator.share(d);
  if (navigator.clipboard?.writeText) env.writeText = (t) => navigator.clipboard.writeText(t);
  return env;
}

function init(ctx: AppContext): void {
  if (!portal.capabilities.share) return; // portal builds hide share (P4-0)
  const { game } = ctx;
  /** Grade at the moment of victory stays for an endless continuation (as on the score card). */
  let wonGrade: Grade | null = null;
  /** The daily run that reaches run_end is the scored one only if its day had none before. */
  let practice = false;
  const slice = dailySlice(ctx.profile);
  /** Encoded replay for the current run end, with the claim it proves (checked against the state at click time). */
  let replay: { claim: ReplayClaim; text: string } | null = null;
  let encoding = 0;

  const card = new ShareCard(() => {
    const s = game.state;
    const c = s.config;
    const r = computeScore(s);
    const length = c.length ?? 'siege';
    const difficulty = c.difficulty ?? 'veteran';
    const daily = c.daily ?? null;
    const text = shareText({
      daily, practice, length, difficulty, score: r.score, grade: wonGrade ?? r.grade, waveLog: s.stats.waveLog,
      streak: slice.get().streak,
      mission: s.mission ? { name: MISSIONS[s.mission.id].name, stars: missionStars(s) } : undefined,
    });
    const claimOk = replay !== null && replay.claim.tick === s.tick && replay.claim.score === r.score && replay.claim.rngState === s.rngState;
    // run code v1 cannot carry an operation's rule: head the text with the week and link the bare page, with the
    // replay hash when there is one (its header carries operation + rule, bound to the week on the receiving side)
    const op = c.operation;
    const body = op === undefined ? text : [`SUNSCAR · OPERATION ${weekOfIndex(op)}`, ...text.split('\n').slice(1)].join('\n');
    const base = shareBase(location.href); // B2: never an app:// link from the desktop build
    const url = op === undefined && !s.mission ? shareUrl(base, encode({
      map: c.map ?? 'scar', mapSeed: c.map === 'gen' ? mapOf(s).seed : undefined, length, difficulty, mutators: c.mutators ?? [], seed: s.seed, target: r.score,
    }), claimOk ? replay!.text : null) : pageUrl(base, claimOk ? replay!.text : null);
    void deliver(shareEnv(), body, url).then((result) => {
      if (result === 'cancelled') return;
      if (result === 'manual') { card.showManual(`${body}\n${url}`); return; }
      if (result === 'clipboard') card.showCopied();
      ctx.bus.emit({ e: 'share', via: result });
    });
  });
  ctx.screens.over.slot('share').append(card.root);

  // every run end (a victory, then an endless fall) re-encodes with the new claim. Polled per frame (once per state
  // and end tick) rather than from the gameOver event, so synchronous test advances are seen too.
  let encodedFor: GameState | null = null;
  let encodedTick = -1;
  ctx.onFrame(() => {
    const s = game.state;
    if (s.phase !== 'won' && s.phase !== 'lost') return;
    if (s === encodedFor && s.tick === encodedTick) return;
    encodedFor = s;
    encodedTick = s.tick;
    if (game.replaying || !game.recordable) return;
    const job = ++encoding;
    const claim = claimOf(s);
    const r = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: game.replayLog().slice(), claim };
    void encodeReplay(r).then((text) => {
      if (job === encoding && s === game.state) replay = text ? { claim, text } : null;
    });
  });

  ctx.bus.on('run_start', () => {
    replay = null;
    encoding++;
    wonGrade = null;
    practice = false;
    card.reset();
  });
  // runs before daily records this attempt (order 101 < 106)
  ctx.bus.on('run_end', (e) => {
    const daily = e.state.config.daily;
    practice = daily !== undefined && slice.get().history[dayOfIndex(daily)]?.scored === true;
    if (e.won) wonGrade = computeScore(e.state).grade;
  });
}

export default { id: 'share', order: 101, init } satisfies Feature;

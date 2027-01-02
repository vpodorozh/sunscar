// Campaign feature (docs/tech/CAMPAIGN.md §5.3). OWNER: package A (B reads it for the UI wiring). Starts a mission
// (campaign screen START, NEXT, `?mission=`), records its result on run_end (stars, Cores once per star, the completion
// reward, grants, `mission_end` / `campaign_complete`), repairs missing grants (boot, profile import, cloud merge),
// keeps the goal chips in sync, keeps a resumed mission's RETRY a mission, returns MENU after a mission to the campaign
// screen, and installs `__game.campaign()` in test / debug sessions. Build-bar locks for a mission's turret list live
// in features/turret-unlocks.ts.
// Order 108: after `operations` (107), before `feats` (110), so the feats evaluator sees the updated slice.
import { MAIN_MISSIONS, MISSIONS, SIDE_MISSIONS } from '../../sim/data/missions';
import { getMap } from '../../sim/map';
import { goalMask, goalViews, missionConfig, missionStars } from '../../sim/mission';
import { buildMods } from '../../sim/mods';
import { isBossWave } from '../../sim/waves';
import type { MapId, MissionId } from '../../sim/types';
import type { CampaignScreen, MissionView } from '../../ui/campaign';
import { el } from '../../ui/dom';
import { t } from '../../ui/i18n';
import { MissionChips } from '../../ui/missionHud';
import { MissionResult, NextButton } from '../../ui/missionResult';
import { mapName } from '../../ui/names';
import { CAMPAIGN_MAPS, grantUnlock } from '../arsenal';
import { MAX_STARS, campaignGrants, nextMission, settleMission, totalStars } from '../campaign';
import { addDebugMethods } from '../debugHook';
import { isRankedConfig } from './bests';
import type { AppContext, Feature } from '../features';
import { arsenalSlice, grantCores } from '../slices/arsenal';
import { campaignSlice, sanitizeCampaign, type CampaignData } from '../slices/campaign';

/** Static facts of every mission for the campaign screen (campaign order: main path, then side missions). */
export function missionViews(): MissionView[] {
  return [...MAIN_MISSIONS, ...SIDE_MISSIONS].map((id) => {
    const d = MISSIONS[id];
    const mods = buildMods(missionConfig(id));
    return {
      id, label: d.side ? 'S' : String(MAIN_MISSIONS.indexOf(id) + 1), name: d.name, map: d.map, mapName: mapName(d.map, undefined, true),
      waves: d.waves.length, allow: d.allow, fort: d.fort, mutators: d.mutators, padLimit: mods.padLimit,
      boss: isBossWave(d.waves[d.waves.length - 1]!), mech: getMap(d.map).mechanic?.kind ?? null, goals: d.goals, side: d.side, after: d.after,
    };
  });
}

function init(ctx: AppContext): void {
  const { game, profile, bus, params } = ctx;
  const slice = campaignSlice(profile);

  /** A reward-map card: select that map in the strip (the strip's own radio, so lastRun and the layers follow). */
  const pickMap = (id: MapId) => {
    ctx.screens.start.root.querySelector<HTMLButtonElement>(`[data-testid="select-map-${id}"]`)?.click();
  };

  // ---- grants and boot repair (§3.5): the campaign slice is the truth; the Arsenal must hold what it earned ----
  const repair = () => { for (const g of campaignGrants(slice.get())) grantUnlock(profile, bus, g); };
  repair();
  slice.subscribe(repair);
  arsenalSlice(profile).subscribe(repair); // a profile import / cloud merge that replaces the ledger

  const startMission = (id: MissionId) => {
    ctx.audio.resume();
    slice.update((d) => { d.last = id; });
    game.setConfigLayer('challenge', { ...missionConfig(id), perks: undefined }); // perks off (CAMPAIGN §1.1)
    game.newRun({ opening: undefined }); // cancels a pending first-run opening
  };

  // ---- campaign screen (lazy chunk) ----
  let screen: CampaignScreen | null = null;
  let loading: Promise<CampaignScreen> | null = null;
  const load = (): Promise<CampaignScreen> => (loading ??= import('../../ui/campaign').then(({ CampaignScreen }) => {
    const s = new CampaignScreen({
      missions: missionViews(),
      maps: CAMPAIGN_MAPS.map((id) => ({ id, name: t(`map.${id}`) })),
      t,
      onStart: (id) => { s.close(); startMission(id); },
      onClose: () => s.close(),
      onPickMap: (id: MapId) => { s.close(); pickMap(id); },
    });
    ctx.overlay.append(s.root);
    s.refresh(slice.get());
    screen = s;
    return s;
  }));
  const openScreen = (selected: MissionId | null) => { void load().then((s) => s.open(selected ?? slice.get().last)); };
  slice.subscribe((d) => screen?.refresh(d));
  addEventListener('keydown', (e) => {
    if (!screen?.isOpen) return;
    if (e.key === 'Escape' || e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); screen.close(); }
  }, true);

  // ---- start screen button ----
  const button = el('button', { class: 'big alt campaign-button', 'data-testid': 'campaign-button' });
  button.addEventListener('click', () => openScreen(null));
  ctx.screens.start.slot('campaign').append(button);
  const label = (d: Readonly<CampaignData>) => { button.textContent = `${t('camp.title')} ${t('camp.stars', { n: totalStars(d), m: MAX_STARS })}`; };
  label(slice.get());
  slice.subscribe(label);

  // ---- `?mission=` (links, tests): START plays it ----
  if (params.mission) game.setConfigLayer('challenge', { ...missionConfig(params.mission), perks: undefined });

  // ---- HUD: goal chips ----
  const tc = ctx.hudRoot.querySelector<HTMLElement>('.blk.tc');
  const chips = tc ? new MissionChips(tc) : null;
  ctx.onFrame(() => { const s = game.state; chips?.set(s.mission ? goalViews(s) : null); });

  // ---- result screen ----
  const result = new MissionResult();
  ctx.screens.over.slot('rewards').prepend(result.root);
  let lastId: MissionId | null = null;
  const next = new NextButton(() => {
    const id = lastId ? nextMission(slice.get(), lastId) : null;
    if (id) startMission(id);
    else game.toMenu(); // the frame hook opens the campaign screen on that mission
  });
  ctx.screens.over.slot('next').append(next.root);
  /** The mission whose result screen is up: MENU from it opens the campaign screen on that mission (§2.4). */
  let endedMission: MissionId | null = null;
  bus.on('run_start', (e) => {
    result.hide();
    next.setVisible(false);
    endedMission = null;
    // a resumed run brings its own config: RETRY must replay a resumed mission as that mission, and must not turn a
    // resumed ordinary run into the mission a stale challenge layer still holds
    if (!e.resumed) return;
    if (e.config.mission !== undefined) game.setConfigLayer('challenge', { ...missionConfig(e.config.mission), perks: undefined });
    else if (game.configLayer('challenge')?.mission !== undefined) game.setConfigLayer('challenge', null);
  });
  ctx.onFrame(() => {
    if (endedMission && game.state.phase === 'menu' && !game.replaying) { const id = endedMission; endedMission = null; openScreen(id); }
  });

  bus.on('run_end', (e) => {
    const s = e.state;
    // debug runs (?god, ?wave, ?money) never pay, as for bests and feats
    if (!s.mission || params.autoplay || game.replaying || !isRankedConfig(s.config)) return;
    const id = s.mission.id;
    lastId = id;
    const stars = missionStars(s as typeof game.state);
    const mask = goalMask(s as typeof game.state);
    const m = settleMission(slice.get(), id, stars, mask);
    slice.replace(m.data); // the subscription grants the Arsenal unlocks (repair)
    if (m.cores > 0) grantCores(profile, bus, m.cores, 'campaign');
    bus.emit({ e: 'mission_end', id, stars, first: m.first });
    if (m.completed) bus.emit({ e: 'campaign_complete' });
    endedMission = id;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    result.show({ stars, goals: goalViews(s as typeof game.state), cores: m.cores, unlocked: m.completed ? [...CAMPAIGN_MAPS] : [] }, !reduced);
    next.setVisible(stars > 0);
  });

  // ---- debug hook (`?test` / `?debug`) ----
  addDebugMethods({
    campaign: (patch) => {
      if (patch) slice.replace(sanitizeCampaign({ ...slice.get(), ...patch }));
      return JSON.parse(JSON.stringify(slice.get())) as CampaignData;
    },
  });
}

export default { id: 'campaign', order: 108, init } satisfies Feature;

// Campaign feature (docs/tech/CAMPAIGN.md §5.3). OWNER: package A (B reads it for the UI wiring). P0 skeleton with
// working logic: starts a mission (campaign screen START, NEXT, `?mission=`), records its result on run_end (stars,
// Cores once per star, grants, `mission_end` / `campaign_complete`), keeps the goal chips in sync, locks the build bar
// to the mission's turrets, and installs `__game.campaign()` in test / debug sessions.
// Order 108: after `operations` (107), before `feats` (110), so the feats evaluator sees the updated slice.
import { FINAL_MISSION, MAIN_MISSIONS, MISSIONS, SIDE_MISSIONS } from '../../sim/data/missions';
import { TURRET_TYPES } from '../../sim/data/turrets';
import { getMap } from '../../sim/map';
import { goalMask, goalViews, missionConfig, missionStars } from '../../sim/mission';
import { buildMods } from '../../sim/mods';
import { isBossWave } from '../../sim/waves';
import type { MapId, MissionId, TurretType } from '../../sim/types';
import type { CampaignScreen, MissionView } from '../../ui/campaign';
import { el } from '../../ui/dom';
import { t } from '../../ui/i18n';
import { MissionChips } from '../../ui/missionHud';
import { MissionResult, NextButton } from '../../ui/missionResult';
import { mapName } from '../../ui/names';
import { CAMPAIGN_MAPS, grantUnlock } from '../arsenal';
import { CAMPAIGN_CORES, MAX_STARS, campaignGrants, mergeResult, nextMission, totalStars } from '../campaign';
import { addDebugMethods } from '../debugHook';
import type { AppContext, Feature } from '../features';
import { grantCores } from '../slices/arsenal';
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
      onPickMap: (_id: MapId) => s.close(), // package A/B: select the map in the strip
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

  // ---- HUD: goal chips, build bar locks ----
  const tc = ctx.hudRoot.querySelector<HTMLElement>('.blk.tc');
  const chips = tc ? new MissionChips(tc) : null;
  let savedLocks: ReadonlySet<TurretType> | null = null;
  let lockedFor = '';
  ctx.onFrame(() => {
    const s = game.state;
    chips?.set(s.mission ? goalViews(s) : null);
    const allow = s.mission ? MISSIONS[s.mission.id].allow : null;
    const key = s.mission && allow ? `${s.mission.id}:${s.seed}` : '';
    if (key === lockedFor) return;
    if (key) {
      savedLocks ??= game.ui.lockedTurrets;
      game.ui.lockedTurrets = new Set(TURRET_TYPES.filter((tt) => !allow!.includes(tt)));
    } else if (savedLocks) {
      game.ui.lockedTurrets = savedLocks;
      savedLocks = null;
    }
    lockedFor = key;
  });

  // ---- result screen ----
  const result = new MissionResult();
  ctx.screens.over.slot('rewards').prepend(result.root);
  let lastId: MissionId | null = null;
  const next = new NextButton(() => {
    const id = lastId ? nextMission(slice.get(), lastId) : null;
    if (id) startMission(id);
    else { game.toMenu(); openScreen(lastId); }
  });
  ctx.screens.over.slot('next').append(next.root);
  bus.on('run_start', () => { result.hide(); next.setVisible(false); });

  bus.on('run_end', (e) => {
    const s = e.state;
    if (!s.mission || params.autoplay || game.replaying) return;
    const id = s.mission.id;
    lastId = id;
    const stars = missionStars(s as typeof game.state);
    const mask = goalMask(s as typeof game.state);
    const m = mergeResult(slice.get(), id, stars, mask);
    let cores = m.cores;
    const wasDone = slice.get().done;
    const data = m.data;
    if (id === FINAL_MISSION && stars > 0 && !data.done) { data.done = true; cores += CAMPAIGN_CORES.done; }
    if (!data.all && totalStars(data) >= MAX_STARS) data.all = true;
    slice.replace(data);
    if (cores > 0) grantCores(profile, bus, cores, 'campaign');
    for (const g of campaignGrants(data)) grantUnlock(profile, bus, g);
    bus.emit({ e: 'mission_end', id, stars, first: m.first });
    if (data.done && !wasDone) bus.emit({ e: 'campaign_complete' });
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    result.show({ stars, goals: goalViews(s as typeof game.state), cores, unlocked: data.done && !wasDone ? [...CAMPAIGN_MAPS] : [] }, !reduced);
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

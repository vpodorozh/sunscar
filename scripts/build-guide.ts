// Player guide generator: writes public/guide.html (served at /guide.html) and docs/PLAYER_GUIDE.md from the game's own
// icon modules, palette CSS and balance data, so neither can drift. Run: `npm run guide`. The prose lives here.
// The game sources use extensionless imports, so they are loaded through Vite's module runner, not plain Node.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
// the UI modules import their stylesheets; none is needed here
const noCss = { name: 'no-css', enforce: 'pre' as const, resolveId: (id: string) => (id.endsWith('.css') ? '\0no-style' : null), load: (id: string) => (id === '\0no-style' ? '' : null) };
const load = async <T>(path: string): Promise<T> => (await runnerImport<T>(root + path, { root, configFile: false, logLevel: 'error', plugins: [noCss] })).module;

const { TURRET_ICON, ENEMY_ICON, GLYPH } = await load<typeof import('../src/ui/icons')>('src/ui/icons.ts');
const { FORT_GLYPH, FORT_ICON } = await load<typeof import('../src/ui/fortressIcons')>('src/ui/fortressIcons.ts');
const { ICONS: GOAL_BODY } = await load<typeof import('../src/ui/icons/goals')>('src/ui/icons/goals.ts');
const { ARROW, SUN } = await load<typeof import('../src/ui/mechHud')>('src/ui/mechHud.ts');
const { padSvg } = await load<typeof import('../src/ui/glyphs')>('src/ui/glyphs.ts');
const { MUTATOR_GLYPHS } = await load<typeof import('../src/ui/daily')>('src/ui/daily.ts');
const { en } = await load<typeof import('../src/ui/locales/en')>('src/ui/locales/en.ts');
const { TURRETS } = await load<typeof import('../src/sim/data/turrets')>('src/sim/data/turrets/index.ts');
const { ENEMIES } = await load<typeof import('../src/sim/data/enemies')>('src/sim/data/enemies/index.ts');
const { CANNON_LEVELS, ORBITAL, OVERCHARGE } = await load<typeof import('../src/sim/data/abilities')>('src/sim/data/abilities.ts');
const { FORT } = await load<typeof import('../src/sim/data/fortress')>('src/sim/data/fortress.ts');
const C = await load<typeof import('../src/sim/constants')>('src/sim/constants.ts');
const { LENGTHS, DIFFICULTIES } = await load<typeof import('../src/sim/data/modes')>('src/sim/data/modes.ts');
const { MUTATORS } = await load<typeof import('../src/sim/data/mutators')>('src/sim/data/mutators.ts');
const { MISSIONS } = await load<typeof import('../src/sim/data/missions')>('src/sim/data/missions.ts');
const { PERKS } = await load<typeof import('../src/sim/data/perks')>('src/sim/data/perks.ts');
const { FEATS } = await load<typeof import('../src/sim/data/feats')>('src/sim/data/feats.ts');
const { BOONS } = await load<typeof import('../src/sim/data/boons')>('src/sim/data/boons.ts');
const { OP_RULES } = await load<typeof import('../src/sim/data/operations')>('src/sim/data/operations.ts');
const { SCORE_WEIGHTS } = await load<typeof import('../src/sim/data/score')>('src/sim/data/score.ts');
const { ENDLESS } = await load<typeof import('../src/sim/data/waves')>('src/sim/data/waves/index.ts');
const A = await load<typeof import('../src/app/arsenal')>('src/app/arsenal.ts');
const { FX_PALETTES } = await load<typeof import('../src/render/palette')>('src/render/palette.ts');
const { DEFAULT_KEYS, keyLabel } = await load<typeof import('../src/app/keys')>('src/app/keys.ts');
const { CAMPAIGN_CORES, MAX_STARS } = await load<typeof import('../src/app/campaign')>('src/app/campaign.ts');
const { MAPS } = await load<typeof import('../src/sim/data/maps')>('src/sim/data/maps/index.ts');

type TurretType = keyof typeof TURRETS;
type EnemyType = keyof typeof ENEMIES;
type MsgId = keyof typeof en;
const msg = (id: string): string => en[id as MsgId] ?? id;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const key = (a: keyof typeof DEFAULT_KEYS) => keyLabel(DEFAULT_KEYS[a]);

// ---- content model (one model, two renderers) ----
interface Item { name: string; text: string; icon?: string; color?: string; more?: string[] }
type Block = { p: string } | { h: string } | { items: Item[] };
interface Section { id: string; title: string; nav: string; blocks: Block[] }

const p = (t: string): Block => ({ p: t });
const h = (t: string): Block => ({ h: t });
const items = (list: Item[]): Block => ({ items: list });
const it = (name: string, text: string, icon?: string, color?: string, more?: string[]): Item => ({ name, text, icon, color, more });

const goalSvg = (k: keyof typeof GOAL_BODY) => `<svg viewBox="0 0 32 32" aria-hidden="true">${GOAL_BODY[k]}</svg>`;
const pad = (...g: Parameters<typeof padSvg>[0][]) => g.map((x) => padSvg(x, 'xbox')).join('');
const text = (s: string) => `<span class="tx" aria-hidden="true">${s}</span>`;
const diamond = (cls: string) => `<span class="dm ${cls}" aria-hidden="true"></span>`;

// colours the HUD gives each icon (styles.css .t-<turret> .ico, .wi, fortress.css --oas)
const css = readFileSync(root + 'src/ui/styles.css', 'utf8');
const fortCss = readFileSync(root + 'src/ui/css/fortress.css', 'utf8');
const turretColor = (t: string) => new RegExp(`\\.t-${t} \\.ico \\{ color: (#[0-9a-f]+)`).exec(css)?.[1] ?? 'var(--orange-hi)';
const cssVars = [...(/:root \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '').matchAll(/--(?:text|dim|faint|panel|panel-2|orange|orange-hi|blue|danger|good|mono|sans):[^;]+;/g)].map((m) => m[0]);
const oasVars = [...fortCss.matchAll(/--oas[\w-]*:[^;]+;/g)].map((m) => m[0]);

// ---- basics ----
const vet = DIFFICULTIES.veteran;
const basics: Section = {
  id: 'basics', title: 'Basics', nav: 'Basics', blocks: [
    p('Enemies walk fixed lanes (and fly straight lanes) to your fortress. Keep Core HP above zero until the last wave is dead.'),
    items([
      it('Core', `${C.START_CORE} HP on ${vet.name} (${DIFFICULTIES.recruit.startCore} Recruit, ${DIFFICULTIES.scorched.startCore} Scorched). Each enemy that gets through takes its leak value. Zero: you lose.`, goalSvg('core'), 'var(--good)'),
      it('Waves', `Skirmish ${LENGTHS.skirmish.finalWave} waves, Siege ${LENGTHS.siege.finalWave}. Countdown ${C.PREGAME_COUNTDOWN} s before wave 1, ${C.NEXT_WAVE_TIMER} s between waves.`),
      it('Build and countdown', 'You can build, upgrade and sell at any time, during a wave too. Tap GO to skip the first countdown.'),
      it('Call a wave early', `CALL +n starts the next wave now: ${C.EARLY_CALL_PER_SECOND} Solite per second left (x${DIFFICULTIES.scorched.earlyCallMult} on Scorched), and ability cooldowns drop by ${C.EARLY_CALL_CD_FACTOR} s per second left.`, GLYPH.play),
      it('Solite (money)', `Start with ${C.START_MONEY}. Earned from kills, wave-clear bonus (40 + 6 x wave) and early calls.`, GLYPH.solite, 'var(--orange)'),
      it('Build', 'Tap a glowing pad, then a turret card (or card first, then pad). One turret per pad.'),
      it('Upgrade', 'Tap a turret. Levels 1 to 3, then choose one of two branches (level 4).'),
      it('Sell', `Refunds ${pct(C.SELL_REFUND)} of everything spent on that turret.`),
      it('Combo', `Kills within ${C.COMBO_WINDOW} s chain. From ${C.COMBO_TIERS.join(' / ')} kills bounty gets +${pct(C.COMBO_BONUS_PER_TIER)} per tier.`),
      it('Sandstorm', `Some waves: turret range x${C.STORM_RANGE_MULT}.`, GLYPH.storm, '#ffcf8a'),
      it('Damage rules', `Armour is subtracted from each hit (at least 1 gets through). Shields recharge ${pct(C.SHIELD_REGEN_RATE)} per second after ${C.SHIELD_REGEN_DELAY} s unhit. Bosses feel half slow and at most ${C.BOSS_STUN_CAP} s stun.`),
      it('Score and grade', `Waves x${SCORE_WEIGHTS.wave}, Core left x${SCORE_WEIGHTS.core}, early-call Solite x${SCORE_WEIGHTS.early}, best combo x${SCORE_WEIGHTS.combo}, win +${SCORE_WEIGHTS.win}, times difficulty and mutator multipliers. Grades S to D.`),
    ]),
  ],
};

// ---- controls ----
const controls: Section = {
  id: 'controls', title: 'Controls', nav: 'Controls', blocks: [
    h('Phone (touch)'),
    items([
      it('Tap pad, then card', 'Build (or card first, then pad).'),
      it('Tap a turret', 'Upgrade, branch, sell. Target mode stays at the turret default on touch.'),
      it('Hold the ground', 'Fire the Bastion Cannon; drag to aim.'),
      it('Drag / pinch / twist', 'Pan, zoom, rotate the camera.'),
      it('Recenter', 'Reset the camera.', GLYPH.recenter),
      it('Orbital', 'Tap the button, drag, release to fire. Second finger cancels.', GLYPH.orbital),
      it('Map objects', 'Tap the fortress for Fortress Works, the sluice doors on Nightbloom, a beam zone on Mirror Flats.'),
    ]),
    h('Keyboard and mouse'),
    items([
      it(`${key('build1')} to ${key('build8')}`, 'Pick turret 1 to 8, then click a pad (Shift keeps it armed).'),
      it('Click / hold ground', 'Fire the Bastion Cannon. Right-click cancels aiming.'),
      it(`${key('next')}`, 'Start / call the next wave.'),
      it(`${key('orbital')} then click / ${key('overcharge')}`, 'Orbital Lance / Overcharge.'),
      it(`${key('upgrade')}, ${key('branchA')} / ${key('branchB')}, ${key('sell')}, ${key('target')}`, 'Upgrade, branch A / B, sell, cycle target mode (first, last, strongest, weakest, closest).'),
      it(`${key('speed')} / ${key('pause')} or ESC / ${key('mute')}`, 'Speed / pause / mute.'),
      it(`${key('fort')} / ${key('flash')} / ${key('gate')}`, 'Fortress Works / Green Flash / map switch (sand gate or beam).'),
      it(`${key('forward')} ${key('left')} ${key('back')} ${key('right')}, wheel, drag, ${key('home')}`, 'Move, zoom and reset the camera.'),
    ]),
    p('Rebinding: Settings, CONTROLS. Pick a row, press a key; a key already in use swaps. ESC cancels, RESET TO DEFAULTS restores. Arrows and numpad also work. Keys follow physical position.'),
    h('Gamepad (Xbox glyphs; PlayStation shapes show automatically; layout is fixed)'),
    items([
      it('Left stick / D-pad', 'Move cursor / jump from pad to pad.', pad('ls', 'dpad')),
      it('Right stick / LT + right stick', 'Pan / rotate and zoom.', pad('rs', 'lt')),
      it('LB / RB', 'Previous / next turret card.', pad('lb', 'rb')),
      it('A / B', 'Build or select / back.', pad('a', 'b')),
      it('X / Y', 'On a turret: upgrade / target mode. Otherwise: Orbital / Overcharge.', pad('x', 'y')),
      it('RT', 'Fire the Bastion Cannon.', pad('rt')),
      it('LT + Y / X / A', 'Fortress Works / Green Flash / map switch.', pad('lt')),
      it('View / Menu', 'Next wave / pause.', pad('view', 'menu')),
      it('R3 / L3', 'Speed / recenter.', pad('r3', 'l3')),
    ]),
  ],
};

// ---- HUD ----
const dot = (cls: string) => `<span class="sq ${cls}" aria-hidden="true"></span>`;
const hud: Section = {
  id: 'hud', title: 'Screen elements and badges', nav: 'Screen', blocks: [
    items([
      it('CORE pips (top left)', 'Core HP; blinks red when low.', dot('good')),
      it('SOLITE', 'Your money.', GLYPH.solite, 'var(--orange)'),
      it('OASITE and green pips', 'Forged crystals; the small pips under Core are plating.', FORT_GLYPH.oasite, 'var(--oas)'),
      it('WAVE x / y', 'Current and last wave (ENDLESS after a win).'),
      it('Timer ring + GO / CALL +n', 'Time to the next wave; tap to start it early.', goalSvg('time')),
      it('STORM tag', 'A sandstorm wave is active.', GLYPH.storm, '#ffcf8a'),
      it('Wave preview', 'Icons and counts of the coming wave. A small corner notch (violet) marks flyers, a red box marks a boss.', ENEMY_ICON.flitwing, '#e6c8ff'),
      it('LANE / AIR tags', 'Where the next wave enters.'),
      it('Speed button', 'Toggles 1x / 2x.', text('1x')),
      it('Pause', 'Pause menu: resume, restart, menu, settings.', GLYPH.pause),
      it('Resume / call', 'Play triangle.', GLYPH.play),
      it('Sound on / off', 'Mute toggle.', GLYPH.sound + GLYPH.muted),
      it('Recenter', 'Reset the camera.', GLYPH.recenter),
      it('Build cards', 'Key number, turret icon, name, price.', TURRET_ICON.pulse, turretColor('pulse')),
      it('ORBITAL / OVERCHARGE', 'Ability buttons; the dark sweep and number are the cooldown.', GLYPH.orbital + GLYPH.overcharge),
      it('BASTION', 'Upgrades the cannon; three pips are its level.', GLYPH.cannon),
      it('FORTRESS chip', 'Opens Fortress Works; shows Oasite and rank bars. Pulses when you can buy.', FORT_GLYPH.fortress, 'var(--oas)'),
      it('GREEN FLASH button', 'Appears once you hold the charge.', FORT_ICON.flash, 'var(--oas)'),
      it('GATE button', 'Nightbloom: arrow shows the open branch; meters show bloom charge.', ARROW),
      it('BEAM button', 'Mirror Flats: four dots are the zones.', SUN, '#ffd27a'),
      it('FLOOD chip', 'Drowned Wadi: time to the flood, then time under water.', goalSvg('flood'), 'var(--blue)'),
      it('Goal chips', 'Campaign only: live goal values; green when secured, red when lost.', goalSvg('star'), 'var(--orange-hi)'),
      it('x n COMBO', 'Current kill chain.'),
      it('Big callouts', 'Wave, boss, cleared bonus, SHREDDING / RAMPAGE / ANNIHILATION / CATACLYSM combos.'),
      it('Red screen edge', 'Core damaged. A boss frame marks boss waves.', dot('danger')),
      it('Orange medal', 'WIN on that map, length and difficulty.', diamond('win')),
      it('Pale gold medal', 'FLAWLESS: won with no leaks.', diamond('flawless')),
      it('Blue diamond', 'Cores, the Arsenal currency.', diamond('cores')),
      it('Lock', 'Not unlocked yet.', goalSvg('lock')),
      it('Share squares', 'In shared text, one per wave: green clean, orange leaked, red boss, black where you fell.', dot('good') + dot('orange') + dot('danger') + dot('black')),
    ]),
  ],
};

// ---- turrets ----
const ABOUT: Record<TurretType, { role: string; a: string; b: string }> = {
  pulse: { role: 'Cheap all-round gun, ground and air.', a: 'Gatling: very fast fire, spins up.', b: 'Sabot: heavy shots, pierces most armour, longer range.' },
  mortar: { role: 'Splash shells with knockback, long range, ground only, cannot hit close targets.', a: 'Cluster: shell splits into bomblets.', b: 'Quake: huge blast that stuns.' },
  arc: { role: 'Chain lightning, triple damage to shields, ground and air.', a: 'Storm: many more jumps, no damage loss.', b: 'Overload: its kills explode.' },
  lance: { role: 'Slow piercing beam that ignores armour, long range, ground and air. Targets the strongest.', a: 'Annihilator: one enormous piercing shot.', b: 'Prism: rapid beam that ramps up on one target.' },
  flak: { role: 'Anti-air: prefers flyers, 2.5x damage to them, small splash; also hits ground.', a: 'Skyshredder: twice the fire rate, 3x air damage.', b: 'Seeker Pods: salvos of homing missiles.' },
  stasis: { role: 'No damage: slows everything in range, ground and air.', a: 'Cryo Lock: freeze pulse every 6 s.', b: 'Resonance: enemies in range take +30% damage.' },
  rail: { role: 'Slow line shot that pierces several ground enemies.', a: 'Skewer: more pierce, ignores armour.', b: 'Shockline: the line burns for 3 s.' },
  mine: { role: 'Seeds mines on the lane while idle; mines chain. Ground only.', a: 'Cluster Field: many small mines, fast seeding.', b: 'Tremor Charge: heavy mines that force a burrowed boss up.' },
};
const AUNLOCK = (t: TurretType) => (A.UNLOCKS[t] ? `Buy in Arsenal: ${A.UNLOCKS[t]!.price} Cores.` : 'Available from the start.');
const turrets: Section = {
  id: 'turrets', title: 'Turrets', nav: 'Turrets', blocks: [
    p('Costs are Solite. dmg and range are for levels 1 / 2 / 3. Campaign missions may allow only some turrets (and lend locked ones).'),
    items((Object.keys(TURRETS) as TurretType[]).map((t) => {
      const d = TURRETS[t];
      const L = d.levels;
      const stat = d.delivery === 'aura'
        ? `Slow ${L.map((l) => pct(l.slow ?? 0)).join(' / ')}, range ${L.map((l) => l.range).join(' / ')}.`
        : `Dmg ${L.map((l) => l.damage).join(' / ')}, shots/s ${L.map((l) => l.rate).join(' / ')}, range ${L.map((l) => l.range).join(' / ')}.`;
      return it(`${d.hotkey}. ${d.name}`, ABOUT[t].role, TURRET_ICON[t], turretColor(t), [
        `Build ${L[0]!.cost}, then ${L[1]!.cost}, ${L[2]!.cost}. ${stat}`,
        `A (${d.branches.A.cost}). ${ABOUT[t].a}`,
        `B (${d.branches.B.cost}). ${ABOUT[t].b}`,
        AUNLOCK(t),
      ]);
    })),
  ],
};

// ---- enemies ----
const FOE: Record<EnemyType, { does: string; counter: string }> = {
  scuttler: { does: 'Tiny, fast swarm.', counter: 'Mortar, Arc Coil, cannon.' },
  raider: { does: 'Basic walker.', counter: 'Pulse.' },
  shieldbearer: { does: 'Energy shield that recharges.', counter: 'Arc Coil (3x on shields); keep hitting it.' },
  crawler: { does: 'Slow and armoured.', counter: 'Sun Lance, Sabot, Rail.' },
  flitwing: { does: 'Fast flyer.', counter: 'Flak.' },
  gunship: { does: 'Tough flyer.', counter: 'Flak, Sun Lance.' },
  walker: { does: 'Heavy tank with thick armour.', counter: 'Sun Lance, Skewer, Orbital.' },
  leviathan: { does: 'Boss. Burrows (untouchable) and surfaces, stunning nearby turrets.', counter: 'Spread turrets; save Orbital and Overcharge for the surface; Tremor Charge forces it up.' },
  splitter: { does: 'Bursts into 4 Scuttlers when killed.', counter: 'Keep splash behind the kill zone.' },
  jammer: { does: 'Turrets within 9 of it lose 30% range.', counter: 'Shoot it first; it is fragile. Cannon works.' },
  burrower: { does: 'Tunnels the first third of its lane, then surfaces.', counter: 'Do not stack all turrets at the entrance.' },
  bulwark: { does: 'Front wall shields enemies marching behind it from direct shots.', counter: 'Splash, or turrets that hit from the side.' },
  colossus: { does: 'Boss. Three armour plates; throws pods of Scuttlers.', counter: 'Break the plates (only 12% reaches the core until then), keep splash along the lane.' },
};
const enemies: Section = {
  id: 'enemies', title: 'Enemies', nav: 'Enemies', blocks: [
    p(`HP is the base value; it grows with each wave. Leak is Core damage if it gets through. Bounty is Solite.`),
    items((Object.keys(ENEMIES) as EnemyType[]).map((e) => {
      const d = ENEMIES[e];
      return it(d.name, FOE[e].does, ENEMY_ICON[e], d.boss ? 'var(--danger)' : d.flying ? '#e6c8ff' : '#e8d2b4', [
        `Counter: ${FOE[e].counter}`,
        `HP ${d.hp}${d.shield ? ` + shield ${d.shield}` : ''}, armour ${d.armor}, leak ${d.leak}, bounty ${d.bounty}${d.flying ? ', flies' : ''}.`,
      ]);
    })),
  ],
};

// ---- abilities ----
const abilities: Section = {
  id: 'abilities', title: 'Abilities', nav: 'Abilities', blocks: [
    items([
      it('Orbital Lance', `Aimed strike after ${ORBITAL.delay} s: ${ORBITAL.damage} damage, radius ${ORBITAL.radius}, ignores armour, ground and air. Cooldown ${ORBITAL.cooldown} s.`, GLYPH.orbital, 'var(--orange-hi)'),
      it('Overcharge', `All turrets fire ${OVERCHARGE.rateMult}x faster for ${OVERCHARGE.duration} s. Cooldown ${OVERCHARGE.cooldown} s.`, GLYPH.overcharge, 'var(--orange-hi)'),
      it('Bastion Cannon', `You aim it: tap and hold. Splash, knockback, ground and air. Upgrade with Solite on the BASTION button.`, GLYPH.cannon, 'var(--orange-hi)',
        CANNON_LEVELS.map((l, i) => `Level ${i + 1}${l.cost ? ` (${l.cost})` : ''}: ${l.damage} damage, splash ${l.splash}, reload ${l.cooldown} s.`)),
    ]),
  ],
};

// ---- fortress works ----
const F = FORT;
const fort: Section = {
  id: 'fortress', title: 'Fortress Works', nav: 'Fortress', blocks: [
    p('A sink for spare Solite: FORGE it into Oasite crystals, then spend Oasite on the fortress. Lasts for this run only.'),
    items([
      it('Oasite', 'The crystal currency.', FORT_GLYPH.oasite, 'var(--oas)'),
      it('FORGE', `Solite to 1 Oasite. First costs ${F.forge.base}; each one costs ${((F.forge.growth - 1) * 100).toFixed(1)}% more than the last. Hold to repeat.`, FORT_GLYPH.oasite, 'var(--oas)'),
      it('ARRAY', `All turret damage up to +${pct(F.array.cap)} (diminishing steps).`, FORT_ICON.array, 'var(--oas)'),
      it('BATTERY', `Tiers 1 to ${F.battery.guns} each add a wall gun (${F.battery.dmg} damage, ${F.battery.rate}/s, range ${F.battery.range} from the gate); later tiers boost gun damage.`, FORT_ICON.battery, 'var(--oas)'),
      it('BASTION', `Cannon damage up to +${pct(F.bastion.cap)}. Needs cannon level ${F.bastion.cannonLevel}.`, FORT_ICON.bastion, 'var(--oas)'),
      it('PLATING', `${F.plating.cost} Oasite for ${F.plating.plates} plates that absorb leaks before the Core. Cap: ${pct(F.plating.capFrac)} of starting Core. Boss leaks ignore plating.`, FORT_ICON.plating, 'var(--oas)'),
      it('GREEN FLASH', `Needs fortress rank ${F.flash.rank}; ${F.flash.cost} Oasite for one charge (hold only one). Shockwave: ${pct(F.flash.frac)} of max HP and shield (bosses ${pct(F.flash.bossFrac)}), ${F.flash.stun} s stun, burrowed enemies safe, ${F.flash.cooldown} s cooldown.`, FORT_ICON.flash, 'var(--oas)'),
    ]),
    p(`ARRAY, BATTERY and BASTION tiers cost ${F.tierBase} Oasite, +1 every ${F.tierStep} tiers. Fortress rank is the sum of their tiers. Not usable in campaign missions that switch it off.`),
  ],
};

// ---- maps ----
type Mech = NonNullable<NonNullable<(typeof MAPS)[keyof typeof MAPS]>['mechanic']>;
const mech = <K extends Mech['kind']>(id: keyof typeof MAPS, kind: K): Extract<Mech, { kind: K }> => {
  const m = MAPS[id]?.mechanic;
  if (!m || m.kind !== kind) throw new Error(`guide: map ${id} has no ${kind} mechanic`);
  return m as Extract<Mech, { kind: K }>;
};
const BEAM = mech('mirror', 'beam');
const VENTS = mech('terraces', 'vents');
const VEINS = mech('veinfall', 'veins');
const mapUnlock = (id: string): string => {
  const u = A.UNLOCKS[id];
  if (!u || u.free) return 'Free.';
  if (u.granted) return 'Win campaign mission 9 (never for sale).';
  return `${u.price} Cores in the Arsenal.`;
};
const mapItem = (id: string, name: string, textLine: string, icon?: string, more: string[] = []) => it(name, textLine, icon, 'var(--orange-hi)', [...more, mapUnlock(id)]);
const maps: Section = {
  id: 'maps', title: 'Maps', nav: 'Maps', blocks: [
    p('Wave 10 brings the Leviathan; the wave 20 finale differs per map.'),
    items([
      mapItem('scar', msg('map.scar'), 'Two ground lanes that merge, two air lanes. Learn here.'),
      mapItem('mirage', msg('map.mirage'), 'Grove pads (around the pool): a turret there grows one stage per cleared wave (+8% damage, +2% range, 5 max); selling resets it. Fords slow walkers 40%.', goalSvg('grove')),
      mapItem('glasspan', msg('map.glasspan'), 'One very long switchback lane; air lanes cross every leg. Long range and splash pay.'),
      mapItem('twinmaw', msg('map.twinmaw'), 'Two lanes that never merge, two gates on opposite sides. Split your budget; storms alternate sides.'),
      mapItem('wadi', msg('map.wadi'), 'Flash floods on some waves: the riverbed lane is swept back (35% max HP, stun), low pads go under water, the column takes the bank.', goalSvg('flood')),
      mapItem('nightbloom', msg('map.nightbloom'), 'A sand gate chooses the branch the column takes (6 s cooldown). A branch left empty blooms: its turrets deal up to +75% damage.', goalSvg('gates')),
      mapItem('mirror', msg('map.mirror'), `A sun beam you move between ${BEAM.zones.length} lane zones (G; ${BEAM.travel} s turn, beam off meanwhile). It burns ground enemies in the lit zone (armour ignored, shields ${BEAM.shieldMult}x as fast, bosses take less); turrets beside the lit zone do ${pct(1 - BEAM.glare)} less damage. Flyers are immune.`, goalSvg('beam')),
      mapItem('terraces', msg('map.terraces'), `${VENTS.vents.length} hot springs. Kills nearby build pressure (${VENTS.need} to fill; it fades when idle); a full spring erupts: ground enemies around it lose ${pct(VENTS.frac)} of max HP, are stunned and thrown back. Bosses only lose ${pct(VENTS.bossFrac)}.`, goalSvg('vents')),
      mapItem('veinfall', msg('map.veinfall'), `Two lanes that cross once. ${VEINS.pads.length} vein pads near the entrances: kills by the turret standing there pay ${VEINS.bonus === 1 ? 'double' : `+${pct(VEINS.bonus)}`} bounty until that vein's ${VEINS.reserve} bonus Solite runs out. Selling the turret keeps what is left. The pads by the crossing cover both lanes.`, goalSvg('veins')),
      mapItem('gen', msg('map.gen'), 'A map generated from a seed (shown as a code). Winning rolls a new one.'),
    ]),
  ],
};

// ---- modes ----
const RULE_TEXT: Record<string, string> = { recruit: 'easier', veteran: 'standard', scorched: 'hard, no perks' };
const missionRows = Object.values(MISSIONS).map((m) => {
  const goal = (g: (typeof m.goals)[number]) => msg(`goal.${g.k}`)
    .replace('{n}', String('max' in g ? g.max : g.min)).replace('{t}', 'max' in g ? `${g.max} s` : '');
  const twist = [
    ...m.mutators.map((x) => MUTATORS[x].name),
    m.allow === null ? '' : m.allow.length ? `only ${m.allow.map((t) => TURRETS[t].name).join(', ')}` : 'no turrets, fortress only',
    m.side ? 'side mission' : '',
    ...m.ops.map((o) => o.k === 'padLimit' ? (o.v ? `${o.v} turrets max` : '')
      : o.k === 'bossHpMult' ? `boss HP x${o.v}` : o.k === 'cannonCdMult' ? `cannon reload x${o.v}` : ''),
    m.money ? `${m.money} Solite` : '',
    m.fort ? 'Fortress Works on' : '',
    m.fortSeed ? `starts with ${m.fortSeed.battery} wall guns and ${m.fortSeed.plating} plates` : '',
  ].filter(Boolean).join('; ').replace(/^[a-z]/, (c) => c.toUpperCase());
  return it(`${m.side ? 'S' : m.id.replace('m0', '')}. ${m.name}`, `${msg(`map.${m.map}`)}, ${m.waves.length} waves, ${m.difficulty}. ${twist}.`, undefined, undefined, [`Goals: ${goal(m.goals[0])}; ${goal(m.goals[1])}.`]);
});
const modes: Section = {
  id: 'modes', title: 'Modes', nav: 'Modes', blocks: [
    items([
      it('Normal', `Pick map, Skirmish or Siege, difficulty (${Object.values(DIFFICULTIES).map((d) => `${d.name}: ${RULE_TEXT[d.id]}`).join('; ')}), optional mutators. A Skirmish boss has x${LENGTHS.skirmish.bossHpMult} HP.`),
      it('Endless and Gauntlet', `After a win, CONTINUE. From then on every ${ENDLESS.bossEvery}th wave is a boss wave and offers 1 of 3 boons (keys 1 to 3); storms every ${ENDLESS.stormEvery}th. Best wave and score are kept per map.`),
      it('Daily Strike', 'One seeded Skirmish per UTC day, same for everyone: Veteran, two mutators, no perks. First try is the scored one and builds a streak (one grace day per week). Pays 20 Cores + 2 per streak day (up to 7).'),
      it('Operations', 'Weekly run with a special rule and a mutator, Veteran or Scorched. Pays 40 / 60 Cores on first clear (half for past weeks). Clear every week of a month on Scorched for its badge. Some weeks are on Uncharted maps.'),
      it('Uncharted', 'Generated map; see Maps.'),
      it('Campaign', `Ten missions (nine in a line plus one side mission). CAMPAIGN on the start screen (shown after your first run). A mission opens once the one before it is won; the side mission opens after mission 5 and blocks nothing. Fixed seed, no perks, no medals, replay any time (best result kept). Stars: 1 for winning + 1 per goal met (${MAX_STARS} total). Each new star pays ${CAMPAIGN_CORES.star} Cores.`),
    ]),
    h('Campaign goals'),
    items([
      it('Leaks', 'Let at most n through.', goalSvg('leaks'), 'var(--orange-hi)'),
      it('Core', 'Win with at least n Core.', goalSvg('core'), 'var(--orange-hi)'),
      it('Turrets', 'Never have more than n at once.', goalSvg('turrets'), 'var(--orange-hi)'),
      it('Boss', 'Kill the boss within the time.', goalSvg('boss'), 'var(--orange-hi)'),
      it('Time', 'Win within the time.', goalSvg('time'), 'var(--orange-hi)'),
      it('Chain', 'Reach a combo of n.', goalSvg('combo'), 'var(--orange-hi)'),
      it('Star', 'Earned star; goal met.', goalSvg('star'), 'var(--orange-hi)'),
      it('Fortress', 'Fortress only, or Works enabled.', goalSvg('fort'), 'var(--orange-hi)'),
      it('Lock', 'Mission locked (finish the one before).', goalSvg('lock')),
      it('Map marks', 'Flood, grove, gates, beam, vents, veins: the map mechanic of the mission.', (['flood', 'grove', 'gates', 'beam', 'vents', 'veins'] as const).map(goalSvg).join('')),
    ]),
    h('Missions'),
    items(missionRows),
    p(`Rewards: winning mission 9 unlocks ${msg('map.mirror')}, ${msg('map.terraces')}, ${msg('map.veinfall')}, the ${FX_PALETTES.verdant.name} palette and ${CAMPAIGN_CORES.done} Cores. All ${MAX_STARS} stars: ${FX_PALETTES.solstice.name} palette.`),
  ],
};

// ---- mutators ----
const MUT_TEXT: Record<keyof typeof MUTATORS, string> = {
  swarm: 'Twice the enemies at half HP.', glass: 'Start with 5 Core.', blackout: 'Permanent sandstorm.', ironclad: 'Ground enemies get +6 armour.',
  nobastion: 'No cannon.', richveins: 'Double starting Solite, -20% bounty.', fastforward: 'Wave timer halved.', airraid: 'Extra flyers every 3rd wave.',
  twinworms: 'Bosses come in pairs.', budget: '10 turrets max.', overclock: 'Overcharge always on; ability cooldowns doubled.',
};
const mutators: Section = {
  id: 'mutators', title: 'Mutators', nav: 'Mutators', blocks: [
    p('Optional rules that multiply your score. Medals are not awarded with mutators. Two marks are shown: the picker / campaign one first, the Daily card one second.'),
    items((Object.keys(MUTATORS) as (keyof typeof MUTATORS)[]).map((id) => {
      const m = MUTATORS[id];
      return it(m.name, `${MUT_TEXT[id]} Score x${m.scoreMult}. ${A.FREE_MUTATORS.includes(id) ? 'Free.' : `${A.MUTATOR_PRICE} Cores.`}`, text(`${m.glyph} ${MUTATOR_GLYPHS[id]}`), 'var(--orange-hi)');
    })),
    h('Operation rules'),
    items(Object.values(OP_RULES).map((r) => it(r.name, `${r.effect}.`))),
    h('Gauntlet boons'),
    items(Object.values(BOONS).map((b) => it(b.name, `${b.line}.`))),
  ],
};

// ---- arsenal ----
const slots = A.SLOT_PRICES;
const arsenal: Section = {
  id: 'arsenal', title: 'Arsenal, Cores and feats', nav: 'Arsenal', blocks: [
    p('ARSENAL on the start screen: perks, feats, medals, style.'),
    h('Earning Cores'),
    items([
      it('Run end', `1 per ${A.EARN.runPer} score, up to ${A.EARN.runCap}.`, diamond('cores')),
      it('Medals', `First win per map / length / difficulty ${A.EARN.medalWin}; flawless +${A.EARN.medalFlawless}.`, diamond('win')),
      it('Feats', `${A.EARN.feat[1]} / ${A.EARN.feat[2]} / ${A.EARN.feat[3]} by tier (pips show the tier).`),
      it('Daily, Operations, Campaign', 'See Modes.'),
    ]),
    h('Buying'),
    items([
      it('Turrets', `Rail Driver and Mine Layer, ${A.TURRET_UNLOCK_PRICE} each.`, TURRET_ICON.rail, turretColor('rail')),
      it('Maps', A.CONTENT_UNLOCKS.maps.map((m) => `${msg(`map.${m}`)} ${A.UNLOCKS[m]!.price}`).join(', ') + '.'),
      it('Perk slots', `1 free, 2nd ${slots[1]}, 3rd ${slots[2]}.`),
      it('Mutators', `${A.MUTATOR_PRICE} each (${A.FREE_MUTATORS.map((m) => MUTATORS[m].name).join(' and ')} are free).`),
      it('Palettes (looks only)', Object.values(FX_PALETTES).map((f) => `${f.name} ${f.granted ? '(campaign)' : f.price || 'free'}`).join(', ') + '.'),
    ]),
    h('Perks (3 slots; off on Scorched, Daily, campaign)'),
    items(Object.values(PERKS).map((q) => it(q.name, `${q.effect}. ${q.price} Cores.`))),
    h('Feats'),
    items(FEATS.map((f) => it(f.name, `${f.desc}.`, undefined, undefined, [`${f.group}, tier ${f.tier}, ${A.EARN.feat[f.tier]} Cores`]))),
  ],
};

// ---- share, settings, install ----
const app: Section = {
  id: 'app', title: 'Sharing, settings, install', nav: 'App', blocks: [
    h('Share and replay'),
    items([
      it('SHARE', 'Copies your result with a replay link. Very long runs share a short challenge code instead.'),
      it('RIVALS', 'Paste a friend’s link or code: the run is re-simulated and verified, then WATCH or BEAT IT.'),
      it('Profile code', 'Settings, PROFILE: EXPORT / IMPORT moves progress to another device. RESET needs HOLD TO ERASE.'),
    ]),
    h('Settings'),
    p('Volumes (master, music, effects), screen shake, reduce flashes, hit-stop, damage numbers, start speed, quality, UI and render scale, language, controls, gamepad options. MENU leaves a run; CONTINUE resumes from the last cleared wave.'),
    h('Install on a phone (works offline)'),
    items([
      it('iPhone / iPad', 'Safari: Share, then Add to Home Screen.'),
      it('Android', 'Chrome: menu, then Install app (or the in-game INSTALL chip from your second visit).'),
      it('Offline and updates', 'Open it once online; after that it plays offline. An update only applies when you tap UPDATE READY on the start screen.'),
    ]),
  ],
};

const SECTIONS: Section[] = [basics, controls, hud, turrets, enemies, abilities, fort, maps, modes, mutators, arsenal, app];
const INTRO = 'Every feature and icon in the game. Generated from the game data by scripts/build-guide.ts.';

// ---- HTML ----
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const itemHtml = (i: Item) => `<li${i.icon ? ' class="ic"' : ''}>${i.icon ? `<span class="i"${i.color ? ` style="color:${i.color}"` : ''}>${i.icon}</span>` : ''}<div><b>${esc(i.name)}</b><p>${esc(i.text)}</p>${
  i.more?.length ? i.more.map((m) => `<p class="m">${esc(m)}</p>`).join('') : ''}</div></li>`;
const blockHtml = (b: Block) => ('p' in b ? `<p>${esc(b.p)}</p>` : 'h' in b ? `<h3>${esc(b.h)}</h3>` : `<ul>${b.items.map(itemHtml).join('\n')}</ul>`);

const STYLE = `:root{${cssVars.join('')}${oasVars.join('')}}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%;scroll-padding-top:calc(60px + env(safe-area-inset-top,0px))}
body{margin:0;background:#150f0b;color:var(--text);font:15px/1.45 var(--sans)}
nav{position:sticky;top:0;z-index:1;display:flex;gap:6px;overflow-x:auto;padding:calc(8px + env(safe-area-inset-top,0px)) 12px 8px;background:#150f0b;border-bottom:1px solid var(--faint);scrollbar-width:none}
nav a{flex:none;display:flex;align-items:center;min-height:40px;padding:0 12px;border:1px solid var(--faint);background:var(--panel-2);color:var(--text);text-decoration:none;font:11px var(--mono);letter-spacing:.12em;text-transform:uppercase}
nav a.play{color:#150f0b;background:var(--orange);border-color:var(--orange);font-weight:700}
main{max-width:760px;margin:0 auto;padding:0 14px calc(40px + env(safe-area-inset-bottom,0px))}
h1{margin:22px 0 4px;font-size:30px;letter-spacing:-.03em;color:var(--orange-hi)}
h2{margin:30px 0 10px;padding-bottom:6px;font-size:20px;letter-spacing:.04em;text-transform:uppercase;border-bottom:2px solid var(--orange);text-wrap:balance}
h3{margin:18px 0 8px;font:12px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}
p{margin:6px 0;text-wrap:pretty}
ul{list-style:none;margin:8px 0;padding:0;display:grid;gap:1px;background:var(--faint);border:1px solid var(--faint)}
li{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:10px 12px;background:#1a120d}
li.ic{grid-template-columns:44px minmax(0,1fr)}
li b{font-weight:800}
li p{margin:2px 0 0;overflow-wrap:anywhere}
li p.m{color:var(--dim);font-size:13.5px}
.i{display:flex;flex-wrap:wrap;align-content:flex-start;justify-content:center;gap:4px;color:var(--orange-hi)}
.i svg{width:36px;height:36px}
.i svg+svg,.i svg:has(+svg),.i .sq+.sq,.i .sq:has(+.sq){width:20px;height:20px}
.sq{width:18px;height:18px}.sq.good{background:var(--good)}.sq.orange{background:var(--orange)}.sq.danger{background:var(--danger)}.sq.black{background:#000;border:1px solid var(--dim)}
.dm{width:16px;height:16px;margin:8px;transform:rotate(45deg)}.dm.cores{background:var(--blue);box-shadow:0 0 8px var(--blue)}.dm.win{background:var(--orange)}.dm.flawless{background:#fff2c8;box-shadow:0 0 10px #ffd278}
.tx{font:700 18px var(--mono);line-height:36px;white-space:nowrap}`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#150f0b">
<link rel="icon" href="data:,">
<title>SUNSCAR player guide</title>
<!-- GENERATED by scripts/build-guide.ts (npm run guide). Do not edit. -->
<style>
${STYLE}
</style>
</head>
<body>
<nav aria-label="Sections"><a class="play" href="./">Play</a>${SECTIONS.map((s) => `<a href="#${s.id}">${esc(s.nav)}</a>`).join('')}</nav>
<main>
<h1>SUNSCAR player guide</h1>
<p>${esc(INTRO)}</p>
${SECTIONS.map((s) => `<section id="${s.id}">\n<h2>${esc(s.title)}</h2>\n${s.blocks.map(blockHtml).join('\n')}\n</section>`).join('\n')}
</main>
</body>
</html>
`;

// ---- Markdown ----
const cell = (s: string) => s.replace(/\|/g, '\\|');
const blockMd = (b: Block) => ('p' in b ? b.p : 'h' in b ? `### ${b.h}` : `| Name | What it is |\n|---|---|\n${b.items.map((i) => `| ${cell(i.name)} | ${cell([i.text, ...(i.more ?? [])].join(' '))} |`).join('\n')}`);
const md = `# SUNSCAR player guide

<!-- GENERATED by scripts/build-guide.ts (npm run guide). Do not edit. -->

The same guide with the icons: <https://vpodorozh.github.io/sunscar/guide.html>

${SECTIONS.map((s) => `## ${s.title}\n\n${s.blocks.map(blockMd).join('\n\n')}`).join('\n\n')}
`;

writeFileSync(root + 'public/guide.html', html);
writeFileSync(root + 'docs/PLAYER_GUIDE.md', md);
console.log(`guide: ${(html.length / 1024).toFixed(0)} KB html, ${(md.length / 1024).toFixed(0)} KB md`);

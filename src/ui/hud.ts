// HUD (DESIGN §9): core pips, animated Solite counter, wave + ring timer + early call, next-wave preview,
// speed/pause/mute, build bar, abilities with radial cooldowns, combo + callouts, turret panel, menus.
// Plain DOM; text nodes and classes change only when their value changes.
import { t, td, upper } from './i18n';
import { orbitalCooldown, overchargeActive, overchargeCooldown } from '../sim/abilities';
import { CANNON_LEVELS } from '../sim/data/abilities';
import { ENEMIES } from '../sim/data/enemies';
import { TURRETS } from '../sim/data/turrets';
import { buildCost, earlyCallBonus } from '../sim/economy';
import { finalWaveOf } from '../sim/score';
import { pregameCountdown } from '../sim/state';
import { nextWaveTimer, waveDefFor } from '../sim/waves';
import type { GameEvent, Result, TurretType } from '../sim/types';
import { barTurrets } from '../app/buildBar';
import type { Game } from '../app/game';
import { el, elHtml, Flag, retrigger, Text } from './dom';
import { Flyers } from './flyers';
import { GLYPH, TURRET_ICON } from './icons';
import { glyph, glyphHtml, type GlyphAction } from './glyphs';
import { Screens } from './screens';
import { TurretPanel } from './turretPanel';
import { WavePreview } from './wavePreview';
import './styles.css';
import './css/buildbar.css';
import './css/i18n.css';

export interface HudHooks {
  toggleMute(): void;
  start(): void;
  turretScreen(padId: number): { x: number; y: number };
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean;
  ui(kind: 'click' | 'deny'): void;
}

/** Core pip cap (Recruit starts with 30 Core; more would not fit the core block). */
const MAX_PIPS = 30;
const RING_C = 2 * Math.PI * 17;

export class Hud {
  private moneyTxt: Text;
  private moneyEl: HTMLElement;
  private moneyShown = 0;
  private coreTxt: Text;
  private coreBlock: HTMLElement;
  private pips: HTMLElement[] = [];
  private pipBox!: HTMLElement;
  private pipState: boolean[] = [];
  private waveNum: Text;
  private waveOf: Text;
  private ring: SVGCircleElement;
  private ringTxt: Text;
  private ringLast = -1;
  private callBtn: HTMLButtonElement;
  private callTxt: Text;
  private callFlag: Flag;
  private stormFlag: Flag;
  private speedTxt: Text;
  private pauseFlag: Flag;
  private muteBtn: HTMLButtonElement;
  private muteLast: boolean | null = null;
  private cards = new Map<TurretType, { btn: HTMLButtonElement; poor: Flag; armed: Flag; locked: Flag; cost: Text }>();
  private bar!: HTMLElement;
  private abilEl!: HTMLElement;
  private fitKey = '';
  private lockedSeen: ReadonlySet<TurretType> | null = null;
  private orb: { btn: HTMLButtonElement; sweep: HTMLElement; txt: Text; ready: Flag; active: Flag; last: number };
  private over: { btn: HTMLButtonElement; sweep: HTMLElement; txt: Text; ready: Flag; active: Flag; last: number };
  private cannonBtn: HTMLButtonElement;
  private cannonTxt: Text;
  private cannonPips: HTMLElement;
  private cannonLast = '';
  private comboEl: HTMLElement;
  private comboTxt: Text;
  private comboShown = 0;
  private callout: HTMLElement;
  private calloutTxt: Text;
  private calloutT = 0;
  private hint: HTMLElement;
  private hintTxt: Text;
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private readonly root: HTMLElement;
  private sheetOpen = false;
  private sheetH = 0;
  private bossFrame: Flag;
  private dmgFrame: HTMLElement;
  private panel: TurretPanel;
  private preview: WavePreview;
  readonly screens: Screens;
  private flyers: Flyers;
  private debugBox: HTMLElement | null = null;
  private pt = { x: 0, y: 0 };
  private flyBudget = 0;
  private menuFlag = new Flag(document.body, 'in-menu');
  /** Any full screen up (start, pause, over): the HUD and lane holograms step back (phones overlap otherwise). */
  private screenFlag = new Flag(document.body, 'in-screen');

  constructor(hud: HTMLElement, overlay: HTMLElement, private readonly game: Game, private readonly hooks: HudHooks) {
    // ---- top-left: core + solite ----
    const tl = el('div', { class: 'blk tl' });
    this.coreBlock = el('div', { class: 'core' });
    const coreHead = el('div', { class: 'row-h' });
    coreHead.append(el('span', { class: 'micro' }, t('hud.core')));
    const coreNum = el('span', { class: 'core-n num', 'data-testid': 'hud-core' });
    coreHead.append(coreNum);
    this.pipBox = el('div', { class: 'pips' });
    this.ensurePips(20);
    this.coreBlock.append(coreHead, this.pipBox);
    const money = el('div', { class: 'money' });
    money.innerHTML = `<span class="sol">${GLYPH.solite}</span>`;
    this.moneyEl = el('span', { class: 'money-n num', 'data-testid': 'hud-money' });
    money.append(this.moneyEl, el('span', { class: 'micro' }, t('hud.solite')));
    tl.append(this.coreBlock, el('div', { class: 'sep' }), money);
    this.coreTxt = new Text(coreNum);
    this.moneyTxt = new Text(this.moneyEl);

    // ---- top-center: wave, ring timer, call, preview ----
    const tc = el('div', { class: 'blk tc' });
    const wave = el('div', { class: 'wave', 'data-testid': 'hud-wave' });
    const wn = el('span', { class: 'wave-n num' });
    const wo = el('span', { class: 'wave-of num' });
    wave.append(el('span', { class: 'micro' }, t('hud.wave')), wn, wo);
    this.waveNum = new Text(wn);
    this.waveOf = new Text(wo);
    const timer = el('div', { class: 'timer' });
    timer.innerHTML = `<svg viewBox="0 0 40 40"><circle class="tb" cx="20" cy="20" r="17"/><circle class="tf" cx="20" cy="20" r="17" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg><span class="tt num"></span>`;
    this.ring = timer.querySelector('.tf') as SVGCircleElement;
    this.ringTxt = new Text(timer.querySelector('.tt') as HTMLElement);
    this.callBtn = el('button', { class: 'call', 'data-testid': 'call-wave', id: 'call-wave', title: t('hud.callTitle') });
    const callTxt = el('span', { class: 'num' });
    this.callBtn.append(callTxt, glyph('next'));
    this.callBtn.addEventListener('click', () => { if (this.game.state.phase === 'menu') this.hooks.start(); else this.game.callNextWave(); });
    this.callTxt = new Text(callTxt);
    this.callFlag = new Flag(this.callBtn, 'live');
    const storm = elHtml('span', { class: 'storm-tag' }, `${GLYPH.storm}<span class="micro">${t('hud.storm')}</span>`);
    this.stormFlag = new Flag(storm, 'on');
    this.preview = new WavePreview(hooks.project);
    const tcMain = el('div', { class: 'tc-main' });
    tcMain.append(wave, timer, this.callBtn, storm);
    tc.append(tcMain, this.preview.root);

    // ---- top-right: speed / pause / mute ----
    const tr = el('div', { class: 'blk tr' });
    const speedBtn = el('button', { class: 'sq', 'data-testid': 'speed-button', title: t('hud.speedTitle') });
    const sp = el('span', { class: 'num' });
    speedBtn.append(sp, glyph('speed'));
    speedBtn.addEventListener('click', () => this.game.setSpeed(this.game.loop.speed === 1 ? 2 : 1));
    this.speedTxt = new Text(sp);
    const pauseBtn = elHtml('button', { class: 'sq', 'data-testid': 'pause-button', title: t('hud.pauseTitle') }, `${GLYPH.pause}${glyphHtml('pause')}`);
    pauseBtn.addEventListener('click', () => this.game.pause(!this.game.loop.paused));
    this.pauseFlag = new Flag(pauseBtn, 'on');
    this.muteBtn = el('button', { class: 'sq', 'data-testid': 'mute-button', title: t('hud.muteTitle') });
    this.muteBtn.addEventListener('click', () => this.hooks.toggleMute());
    // recenter: touch only (CSS); desktop has Home
    const recenter = elHtml('button', { class: 'sq recenter', 'data-testid': 'camera-reset', title: t('hud.resetCamera'), 'aria-label': t('hud.resetCamera') }, GLYPH.recenter);
    recenter.addEventListener('click', () => { window.dispatchEvent(new CustomEvent('sunscar:camera-reset')); this.hooks.ui('click'); });
    tr.append(speedBtn, pauseBtn, this.muteBtn, recenter);

    // ---- bottom-center: build bar ----
    // cards from the turret registry (P3-0); > 6 visible cards switch the phone layouts (styles.css `.build.many`)
    const bar = el('div', { class: 'blk build', 'data-testid': 'build-bar' });
    this.bar = bar;
    for (const type of barTurrets(game.params)) {
      const def = TURRETS[type];
      const b = el('button', { class: `card t-${type}`, 'data-testid': `build-${type}`, title: `${td(`turret.${type}.name`, def.name)} (${def.hotkey})` });
      b.innerHTML = `${glyphHtml(`build${def.hotkey}` as GlyphAction)}<span class="ico">${TURRET_ICON[type]}</span><span class="nm">${td(`turret.${type}.short`, upper(def.name))}</span><span class="cost num">${def.levels[0].cost}</span>`;
      b.addEventListener('click', () => this.onCard(type));
      bar.appendChild(b);
      this.cards.set(type, { btn: b, poor: new Flag(b, 'poor'), armed: new Flag(b, 'armed'), locked: new Flag(b, 'locked'), cost: new Text(b.querySelector<HTMLElement>('.cost')!) });
    }
    this.syncLocks(game.ui.lockedTurrets);

    // ---- bottom-right: abilities + cannon ----
    const ab = el('div', { class: 'blk abil' });
    const mkAbility = (id: string, key: GlyphAction, name: string, icon: string, title: string) => {
      const btn = el('button', { class: 'ab', 'data-testid': id, title });
      const sweep = el('span', { class: 'sweep' });
      const txt = el('span', { class: 'cdt num' });
      btn.append(elHtml('span', { class: 'ico' }, icon), sweep, txt, glyph(key), el('span', { class: 'nm' }, name));
      return { btn, sweep, txt: new Text(txt), ready: new Flag(btn, 'ready'), active: new Flag(btn, 'active'), last: -1 };
    };
    this.orb = mkAbility('ability-orbital', 'orbital', t('hud.orbital'), GLYPH.orbital, t('hud.orbitalTitle'));
    this.orb.btn.addEventListener('click', () => { const ui = this.game.ui; ui.targeting = ui.targeting ? null : 'orbital'; ui.armed = null; this.hooks.ui('click'); });
    this.over = mkAbility('ability-overcharge', 'overcharge', t('hud.overcharge'), GLYPH.overcharge, t('hud.overchargeTitle'));
    this.over.btn.addEventListener('click', () => this.game.castOvercharge());
    this.cannonBtn = el('button', { class: 'cannon', 'data-testid': 'cannon-upgrade', title: t('hud.cannonTitle') });
    this.cannonPips = el('span', { class: 'cpips' });
    const cTxt = el('span', { class: 'ct num' });
    this.cannonBtn.append(elHtml('span', { class: 'ico' }, GLYPH.cannon), el('span', { class: 'nm' }, t('hud.bastion')), this.cannonPips, cTxt);
    this.cannonBtn.addEventListener('click', () => this.game.upgradeCannon());
    this.cannonTxt = new Text(cTxt);
    ab.append(this.orb.btn, this.over.btn, this.cannonBtn);
    this.abilEl = ab;

    // ---- centre: combo + callout, hint, frames ----
    this.comboEl = el('div', { class: 'combo' });
    const cn = el('span', { class: 'num' });
    this.comboEl.append(el('span', { class: 'x' }, '×'), cn, el('span', { class: 'micro' }, t('hud.combo')));
    this.comboTxt = new Text(cn);
    this.callout = el('div', { class: 'callout' });
    this.calloutTxt = new Text(this.callout);
    this.hint = el('div', { class: 'hint hidden' });
    const hintLabel = el('span');
    this.hintTxt = new Text(hintLabel);
    const cancel = el('button', { class: 'hint-x', 'data-testid': 'hint-cancel', 'aria-label': t('hud.cancel') }, '✕');
    cancel.addEventListener('click', () => { this.game.ui.armed = null; this.game.ui.targeting = null; this.hooks.ui('click'); });
    this.hint.append(hintLabel, cancel);
    const bossFrame = el('div', { class: 'frame boss' });
    this.bossFrame = new Flag(bossFrame, 'on');
    this.dmgFrame = el('div', { class: 'frame dmg' });

    this.panel = new TurretPanel(game, {
      turretScreen: hooks.turretScreen, ui: hooks.ui,
      modeChanged: (m) => this.showCallout(t('callout.target', { mode: t(`targetMode.${m}`) }), 'clear'),
    });

    const passive = el('div', { class: 'passive' });
    passive.append(this.preview.holoLayer, bossFrame, this.dmgFrame, this.comboEl, this.callout);
    hud.append(passive, tl, tc, tr, bar, ab, this.hint, this.panel.root);
    this.root = hud;
    window.addEventListener('orientationchange', () => window.dispatchEvent(new CustomEvent('sunscar:layout')));
    this.flyers = new Flyers(passive);

    this.screens = new Screens(overlay, game, hooks.start);
    this.moneyShown = game.state.money;
    if (game.params.debug) {
      this.debugBox = el('div', { class: 'debug num' });
      passive.appendChild(this.debugBox);
    }
  }

  /** Solite counter position (for mote/flyer targets). */
  moneyAnchor(): { x: number; y: number } {
    const r = this.moneyEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Boss callout: the first boss of the wave by name (LEVIATHAN, SAND COLOSSUS). */
  private bossName(wave: number): string {
    const g = waveDefFor(this.game.state, wave).groups.find((x) => ENEMIES[x.type].boss);
    return upper(g ? td(`enemy.${g.type}`, ENEMIES[g.type].name) : t('callout.boss'));
  }

  /** Hide Arsenal-locked cards; tag the bar with its visible card count. */
  private syncLocks(locked: ReadonlySet<TurretType>): void {
    this.lockedSeen = locked;
    let n = 0;
    for (const [type, c] of this.cards) {
      c.locked.set(locked.has(type));
      if (!locked.has(type)) n++;
    }
    this.bar.dataset.cards = String(n);
    this.bar.classList.toggle('many', n > 6);
  }

  private onCard(type: TurretType): void {
    const ui = this.game.ui;
    const pad = ui.selectedPad;
    if (pad !== null && this.game.state.pads[pad]!.turretId === null) {
      this.game.placeTurret(pad, type);
      return;
    }
    ui.armed = ui.armed === type ? null : type;
    ui.targeting = null;
    this.hooks.ui('click');
  }

  /** One pip per starting Core (RunMods.startCore: Glass 5, Recruit 30), capped at MAX_PIPS. */
  private ensurePips(n: number): void {
    const want = Math.max(1, Math.min(MAX_PIPS, n));
    if (want === this.pips.length) return;
    this.pipBox.replaceChildren();
    this.pips = [];
    this.pipState = [];
    for (let i = 0; i < want; i++) { const p = el('i'); this.pipBox.appendChild(p); this.pips.push(p); this.pipState.push(true); }
  }

  /** Feedback for failed commands. */
  onResult(action: string, r: Result): void {
    if (r.ok) return;
    if (r.reason === 'money') {
      this.hooks.ui('deny');
      if (action === 'build') {
        const type = this.game.ui.armed;
        for (const [t, c] of this.cards) if (!type || t === type) retrigger(c.btn, 'deny');
      } else if (action === 'cannon') retrigger(this.cannonBtn, 'deny');
      else if (action === 'upgrade') retrigger(this.panel.root, 'deny');
      retrigger(this.moneyEl.parentElement!, 'deny');
    } else if (r.reason === 'limit' && action === 'build') { // RunMods.padLimit (Budget mutator)
      this.hooks.ui('deny');
      for (const [, c] of this.cards) retrigger(c.btn, 'deny');
    } else if (r.reason === 'disabled') { // RunMods.cannonEnabled false (No Bastion mutator)
      this.hooks.ui('deny');
      retrigger(this.cannonBtn, 'deny');
    } else if (r.reason === 'cooldown' && (action === 'orbital' || action === 'overcharge')) {
      this.hooks.ui('deny');
      retrigger(action === 'orbital' ? this.orb.btn : this.over.btn, 'deny');
    }
  }

  handle(events: readonly GameEvent[]): void {
    const s = this.game.state;
    for (const e of events) {
      switch (e.t) {
        case 'combo':
          if (e.callout) this.showCallout(td(`callout.${e.callout}`, e.callout), 'combo');
          break;
        case 'waveStart':
          if (e.boss) this.showCallout(this.bossName(e.wave), 'boss');
          else if (e.storm) this.showCallout(t('callout.sandstorm'), 'storm');
          else this.showCallout(t('callout.wave', { n: e.wave }), 'wave');
          break;
        case 'waveClear':
          if (e.wave === s.wave && s.phase === 'playing') this.showCallout(t('callout.cleared', { n: e.bonus }), 'clear');
          break;
        case 'money':
          if (e.delta > 0) retrigger(this.moneyEl.parentElement!, 'gain');
          break;
        case 'death':
          if (e.type === 'colossus') this.showCallout(t('callout.colossusDown'), 'boss');
          if (this.flyBudget > 0 && this.hooks.project(e.x, 2, e.z, this.pt)) {
            this.flyBudget--;
            this.flyers.launch(this.pt.x, this.pt.y, `+${e.bounty}`, e.bounty >= 40 ? 'big' : '');
          }
          break;
        case 'sell': {
          const pad = s.pads[e.padId];
          if (pad && this.hooks.project(pad.x, 2, pad.z, this.pt)) {
            this.flyers.launch(this.pt.x, this.pt.y, `+${e.amount}`, 'big coin', 0.5);
            for (let i = 0; i < 4; i++) this.flyers.launch(this.pt.x + (Math.random() - 0.5) * 40, this.pt.y + (Math.random() - 0.5) * 30, '◆', 'coin', 0.4 + i * 0.06);
          }
          break;
        }
        case 'leak':
          retrigger(this.dmgFrame, 'hit');
          retrigger(this.coreBlock, 'hit');
          break;
        case 'earlyCall':
          this.showCallout(t('callout.early', { n: e.bonus }), 'clear');
          break;
        case 'plateBreak': // P3-E Sand Colossus
          this.showCallout(e.plate >= 2 ? t('callout.coreExposed') : t('callout.plate', { n: e.plate + 1 }), e.plate >= 2 ? 'boss' : 'combo');
          break;
        default: break;
      }
    }
  }

  showCallout(text: string, kind: string): void {
    this.calloutTxt.set(text);
    this.callout.className = `callout ${kind}`;
    retrigger(this.callout, 'show');
    this.calloutT = kind === 'boss' ? 2 : 0.9;
  }

  /**
   * Desktop, Deck and phone landscape: the build bar must clear the ability block, which grows with map and fortress
   * buttons (Nightbloom GATE + FORT chip + a held flash: 1.1.0). When they would overlap the bar anchors left
   * (`.fit-left`) and, if still too wide, scrolls horizontally. Layout is read only when the inputs change.
   */
  private fitBuildBar(): void {
    const abil = this.abilEl, bar = this.bar;
    let n = 0;
    for (const c of abil.children) if (!c.classList.contains('hidden')) n++;
    const key = `${window.innerWidth}x${window.innerHeight}|${n}|${bar.querySelectorAll('.card:not(.locked)').length}|${bar.classList.contains('many')}`;
    if (key === this.fitKey) return;
    this.fitKey = key;
    bar.classList.remove('fit-left');
    bar.style.maxWidth = '';
    if (window.matchMedia('(orientation: portrait) and (max-width: 520px)').matches) return; // phone portrait: abilities stack above the bar
    const a = abil.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    if (a.width === 0 || b.width === 0) { this.fitKey = ''; return; } // not laid out yet: retry next frame
    const z = b.width / (bar.offsetWidth || 1); // CSS zoom (Deck 150 %)
    if (b.right <= a.left - 8 * z) return;
    bar.classList.add('fit-left');
    const b2 = bar.getBoundingClientRect();
    if (b2.right > a.left - 8 * z) bar.style.maxWidth = `${Math.max(120, Math.floor((a.left - 8 * z - b2.left) / z))}px`;
  }

  update(dt: number, debugText?: string): void {
    const s = this.game.state;
    const ui = this.game.ui;
    this.flyBudget = Math.min(4, this.flyBudget + dt * 14);
    this.menuFlag.set(s.phase === 'menu');
    this.screenFlag.set(s.phase === 'menu' || s.phase === 'won' || s.phase === 'lost' || this.game.loop.paused);
    this.fitBuildBar();

    // money counter: quick count animation (settles within ~0.3 s)
    const diff = s.money - this.moneyShown;
    if (diff !== 0) {
      const step = Math.abs(diff) <= 1 ? diff : Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 14)));
      this.moneyShown += step;
    }
    this.moneyTxt.set(String(this.moneyShown));
    this.coreTxt.set(String(s.coreHp));
    this.ensurePips(s.mods.startCore);
    for (let i = 0; i < this.pips.length; i++) {
      const on = i < s.coreHp;
      if (on !== this.pipState[i]) { this.pipState[i] = on; this.pips[i]!.classList.toggle('off', !on); }
    }
    this.coreBlock.classList.toggle('low', s.coreHp <= Math.ceil(s.mods.startCore / 4)); // 5 of 20
    this.waveNum.set(String(s.wave).padStart(2, '0'));
    this.waveOf.set(s.endless ? t('hud.endless') : `/ ${finalWaveOf(s)}`);
    this.stormFlag.set(s.storm);

    // ring timer
    const counting = s.countdown > 0 && (s.phase === 'playing' || s.phase === 'countdown');
    const total = s.phase === 'countdown' ? pregameCountdown(s.config) : nextWaveTimer(s);
    const frac = counting ? Math.max(0, Math.min(1, s.countdown / total)) : 0;
    const q = Math.round(frac * 200);
    if (q !== this.ringLast) { this.ringLast = q; this.ring.setAttribute('stroke-dashoffset', String(RING_C * (1 - frac))); }
    this.ringTxt.set(counting ? String(Math.ceil(s.countdown)) : s.phase === 'playing' ? '—' : '');
    this.callBtn.disabled = !counting && s.phase !== 'menu';
    this.callFlag.set(counting);
    this.callTxt.set(s.phase === 'countdown' ? t('hud.go') : counting ? t('hud.callBonus', { n: earlyCallBonus(s, s.countdown) }) : t('hud.call'));

    this.speedTxt.set(`${this.game.loop.speed}×`);
    this.pauseFlag.set(this.game.loop.paused);
    if (ui.muted !== this.muteLast) {
      this.muteLast = ui.muted;
      this.muteBtn.innerHTML = `${ui.muted ? GLYPH.muted : GLYPH.sound}${glyphHtml('mute')}`;
      this.muteBtn.classList.toggle('on', ui.muted);
    }

    if (ui.lockedTurrets !== this.lockedSeen) this.syncLocks(ui.lockedTurrets);
    for (const [type, c] of this.cards) {
      const cost = buildCost(s, type); // mods: buildCostMult (run price, not the table price)
      c.cost.set(String(cost));
      c.poor.set(cost > s.money);
      c.armed.set(ui.armed === type);
    }

    // abilities
    const a = s.abilities;
    this.ability(this.orb, a.orbital.cd, orbitalCooldown(s), ui.targeting === 'orbital');
    this.ability(this.over, a.overcharge.cd, overchargeCooldown(s), overchargeActive(s));
    const next = CANNON_LEVELS[a.cannon.level];
    const ckey = `${a.cannon.level}|${next ? next.cost <= s.money : 'max'}|${s.mods.cannonEnabled}`;
    if (ckey !== this.cannonLast) {
      this.cannonLast = ckey;
      this.cannonPips.innerHTML = [1, 2, 3].map((i) => `<i class="${i <= a.cannon.level ? 'on' : ''}"></i>`).join('');
      this.cannonTxt.set(next ? `▲ ${next.cost}` : t('hud.max'));
      this.cannonBtn.disabled = !next || !s.mods.cannonEnabled;
      this.cannonBtn.classList.toggle('poor', !!next && next.cost > s.money);
    }

    // combo
    const combo = s.combo.count >= 3 ? s.combo.count : 0;
    if (combo !== this.comboShown) {
      if (combo > this.comboShown) retrigger(this.comboEl, 'bump');
      this.comboShown = combo;
      this.comboTxt.set(String(combo));
      this.comboEl.classList.toggle('on', combo > 0);
      this.comboEl.dataset.tier = String(combo >= 40 ? 3 : combo >= 20 ? 2 : combo >= 10 ? 1 : 0);
    }
    if (this.calloutT > 0) {
      this.calloutT -= dt;
      if (this.calloutT <= 0) this.callout.classList.remove('show');
    }
    const input = document.documentElement.dataset.input;
    const touch = input ? input === 'touch' : this.coarse.matches;
    const pad = input === 'pad';
    const armedName = ui.armed ? upper(td(`turret.${ui.armed}.name`, TURRETS[ui.armed].name)) : '';
    const hint = ui.targeting === 'orbital' ? t(pad ? 'pad.hint.orbital' : touch ? 'hud.hint.orbitalTouch' : 'hud.hint.orbital')
      : ui.armed ? (pad ? t('pad.hint.build', { name: armedName }) : touch ? t('hud.hint.tapPad') : t('hud.hint.build', { name: armedName })) : '';
    this.hint.classList.toggle('hidden', !hint);
    this.hintTxt.set(hint);

    // boss warning frame: from the countdown before a boss wave through the wave
    this.bossFrame.set(this.preview.root.classList.contains('boss') && !this.preview.root.classList.contains('hidden') && s.phase !== 'menu');

    this.preview.update(s);
    this.panel.update();
    this.syncSheet();
    this.screens.update();
    const anchor = this.moneyAnchor();
    this.flyers.setTarget(anchor.x, anchor.y);
    this.flyers.update(dt);
    if (this.debugBox && debugText !== undefined) this.debugBox.textContent = debugText;
  }

  /** Phone layouts dock the turret panel as a sheet; CSS and the camera need to know. */
  private syncSheet(): void {
    const open = this.panel.isSheet;
    if (open) {
      const h = this.panel.root.offsetHeight;
      if (h !== this.sheetH) { this.sheetH = h; this.root.style.setProperty('--sheet-h', `${h}px`); }
    }
    if (open === this.sheetOpen) return;
    this.sheetOpen = open;
    this.root.classList.toggle('has-sheet', open);
    window.dispatchEvent(new CustomEvent('sunscar:layout'));
  }

  private ability(o: { btn: HTMLButtonElement; sweep: HTMLElement; txt: Text; ready: Flag; active: Flag; last: number }, cd: number, max: number, active: boolean): void {
    const frac = Math.max(0, Math.min(1, cd / max));
    const q = Math.round(frac * 360);
    if (q !== o.last) {
      o.last = q;
      o.sweep.style.background = q > 0 ? `conic-gradient(rgba(8,6,5,0.78) ${q}deg, transparent ${q}deg)` : 'transparent';
      if (q === 0) retrigger(o.btn, 'flashready');
    }
    o.txt.set(cd > 0 ? String(Math.ceil(cd)) : '');
    o.ready.set(cd <= 0);
    o.active.set(active);
  }

  reset(): void {
    this.flyers.clear();
    this.moneyShown = this.game.state.money;
  }
}

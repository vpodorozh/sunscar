// Minimal playable HUD (M1/M2 level). Plain DOM, text nodes updated only on change.
import { FINAL_WAVE } from '../sim/constants';
import { CANNON_LEVELS, ORBITAL, OVERCHARGE } from '../sim/data/abilities';
import { TURRETS, TURRET_TYPES } from '../sim/data/turrets';
import { branchCost, earlyCallBonus, sellValue, upgradeCost } from '../sim/economy';
import { effectiveRange, turretStats } from '../sim/turrets';
import type { GameEvent, Result, TurretLevelStats, TurretType } from '../sim/types';
import type { Game } from '../app/game';
import './styles.css';

const GLYPH_COLOR: Record<TurretType, string> = {
  pulse: '#ffc46b', mortar: '#ff8a1f', arc: '#7df3ff', lance: '#fff1c9', flak: '#ffe14a', stasis: '#3ad1ff',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Sets textContent only when it changed. */
class Text {
  private last = '';
  constructor(readonly node: HTMLElement) {}
  set(v: string): void {
    if (v !== this.last) { this.last = v; this.node.textContent = v; }
  }
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export class Hud {
  private money: Text;
  private core: Text;
  private pips: HTMLElement[] = [];
  private wave: Text;
  private storm: HTMLElement;
  private countdown: Text;
  private callBtn: HTMLButtonElement;
  private callTxt: Text;
  private speedBtn: HTMLButtonElement;
  private pauseBtn: HTMLButtonElement;
  private muteBtn: HTMLButtonElement;
  private cards = new Map<TurretType, HTMLButtonElement>();
  private orbitalBtn: HTMLButtonElement;
  private overBtn: HTMLButtonElement;
  private cannonBtn: HTMLButtonElement;
  private cdOrb: HTMLElement;
  private cdOver: HTMLElement;
  private cannonTxt: Text;
  private panel: HTMLElement;
  private panelKey = '';
  private callout: HTMLElement;
  private calloutT = 0;
  private combo: Text;
  private hint: HTMLElement;
  private hintTxt: Text;
  private startScreen: HTMLElement;
  private pauseScreen: HTMLElement;
  private overScreen: HTMLElement;
  private overTitle: Text;
  private overStats: HTMLElement;
  private continueBtn: HTMLButtonElement;
  private debugBox: HTMLElement | null = null;
  private lastPhase = '';

  constructor(hud: HTMLElement, overlay: HTMLElement, private readonly game: Game, private readonly hooks: {
    toggleMute(): void; turretScreen(padId: number): { x: number; y: number };
  }) {
    // top-left: core + money
    const tl = el('div', { class: 'panel top-left' });
    const coreRow = el('div', { class: 'core-row' });
    const pips = el('div', { class: 'pips' });
    for (let i = 0; i < 20; i++) { const p = el('div', { class: 'pip' }); pips.appendChild(p); this.pips.push(p); }
    const coreNum = el('span', { class: 'num', 'data-testid': 'hud-core' });
    coreRow.append(pips, coreNum);
    const money = el('div', { class: 'money num' });
    const moneyNum = el('span', { 'data-testid': 'hud-money' });
    money.append(moneyNum, el('small', {}, 'SOLITE'));
    tl.append(coreRow, money);
    this.core = new Text(coreNum);
    this.money = new Text(moneyNum);

    // top-center: wave + countdown + call
    const tc = el('div', { class: 'panel top-center' });
    const wave = el('span', { class: 'wave num', 'data-testid': 'hud-wave' });
    this.storm = el('span', { class: 'storm hidden' }, 'STORM');
    const cd = el('span', { class: 'countdown num' });
    this.callBtn = el('button', { 'data-testid': 'call-wave', id: 'call-wave', title: 'Call next wave (Space)' });
    const callTxt = el('span', { class: 'num' });
    this.callBtn.append(callTxt);
    this.callBtn.addEventListener('click', () => { this.game.callNextWave(); });
    tc.append(wave, this.storm, cd, this.callBtn);
    this.wave = new Text(wave);
    this.countdown = new Text(cd);
    this.callTxt = new Text(callTxt);

    // top-right: speed / pause / mute
    const tr = el('div', { class: 'panel top-right' });
    this.speedBtn = el('button', { 'data-testid': 'speed-button', title: 'Speed (F)' }, '1x');
    this.speedBtn.addEventListener('click', () => this.game.setSpeed(this.game.loop.speed === 1 ? 2 : 1));
    this.pauseBtn = el('button', { 'data-testid': 'pause-button', title: 'Pause (P)' }, 'II');
    this.pauseBtn.addEventListener('click', () => this.game.pause(!this.game.loop.paused));
    this.muteBtn = el('button', { 'data-testid': 'mute-button', title: 'Mute (M)' }, 'SND');
    this.muteBtn.addEventListener('click', () => this.hooks.toggleMute());
    tr.append(this.speedBtn, this.pauseBtn, this.muteBtn);

    // build bar
    const bar = el('div', { class: 'panel build-bar' });
    for (const type of TURRET_TYPES) {
      const def = TURRETS[type];
      const b = el('button', { class: 'card', 'data-testid': `build-${type}`, title: `${def.name} (${def.hotkey})` });
      const glyph = el('div', { class: 'glyph' });
      glyph.style.background = GLYPH_COLOR[type];
      b.append(el('span', { class: 'key' }, String(def.hotkey)), glyph, el('span', { class: 'name' }, def.name), el('span', { class: 'cost num' }, String(def.levels[0].cost)));
      b.addEventListener('click', () => this.onCard(type));
      bar.appendChild(b);
      this.cards.set(type, b);
    }

    // abilities
    const ab = el('div', { class: 'panel abilities' });
    this.orbitalBtn = el('button', { class: 'ability', 'data-testid': 'ability-orbital', title: 'Orbital Lance (Q, then click)' });
    this.cdOrb = el('div', { class: 'cd' });
    this.orbitalBtn.append(el('span', { class: 'label' }, 'Q'), el('span', { class: 'sub' }, 'ORBITAL'), this.cdOrb);
    this.orbitalBtn.addEventListener('click', () => { this.game.ui.targeting = this.game.ui.targeting ? null : 'orbital'; });
    this.overBtn = el('button', { class: 'ability', 'data-testid': 'ability-overcharge', title: 'Overcharge (E)' });
    this.cdOver = el('div', { class: 'cd' });
    this.overBtn.append(el('span', { class: 'label' }, 'E'), el('span', { class: 'sub' }, 'OVERCHARGE'), this.cdOver);
    this.overBtn.addEventListener('click', () => this.game.castOvercharge());
    this.cannonBtn = el('button', { class: 'ability', 'data-testid': 'cannon-upgrade', title: 'Upgrade Bastion Cannon' });
    const cTxt = el('span', { class: 'sub num' });
    this.cannonBtn.append(el('span', { class: 'label' }, 'CANNON'), cTxt);
    this.cannonBtn.addEventListener('click', () => this.game.upgradeCannon());
    this.cannonTxt = new Text(cTxt);
    ab.append(this.orbitalBtn, this.overBtn, this.cannonBtn);

    // turret panel
    this.panel = el('div', { class: 'panel hidden', id: 'turret-panel', 'data-testid': 'turret-panel' });
    this.panel.addEventListener('click', (e) => this.onPanelClick(e));

    this.combo = new Text(el('div', { class: 'combo num' }));
    this.callout = el('div', { class: 'callout' });
    this.hint = el('div', { class: 'panel hint hidden' });
    this.hintTxt = new Text(this.hint);

    hud.append(tl, tc, tr, bar, ab, this.panel, this.combo.node, this.callout, this.hint);

    // overlay screens
    this.startScreen = el('div', { class: 'screen' });
    const startBtn = el('button', { class: 'big', 'data-testid': 'start-button' }, 'START');
    startBtn.addEventListener('click', () => this.game.start());
    const glyphs = el('div', { class: 'glyphs' });
    glyphs.innerHTML = [
      ['LMB', 'pad: select · ground: fire'], ['1-6', 'build'], ['U/X/T', 'upgrade/sell/target'], ['Q', 'orbital'],
      ['E', 'overcharge'], ['Space', 'next wave'], ['F', 'speed'], ['P', 'pause'], ['WASD', 'pan'], ['RMB', 'rotate'],
    ].map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('');
    this.startScreen.append(el('h1', {}, 'SUNSCAR'), startBtn, glyphs);

    this.pauseScreen = el('div', { class: 'screen hidden' });
    const resume = el('button', { class: 'big', 'data-testid': 'resume-button' }, 'RESUME');
    resume.addEventListener('click', () => this.game.pause(false));
    const seedLine = el('div', { class: 'num' });
    this.pauseScreen.append(el('h2', {}, 'PAUSED'), resume, seedLine);
    this.pauseScreen.dataset.seed = '';

    this.overScreen = el('div', { class: 'screen hidden', 'data-testid': 'gameover' });
    const title = el('h2');
    this.overTitle = new Text(title);
    this.overStats = el('div', { class: 'statline num' });
    const retry = el('button', { class: 'big', 'data-testid': 'retry-button' }, 'RETRY');
    retry.addEventListener('click', () => this.game.restart());
    this.continueBtn = el('button', { class: 'big hidden', 'data-testid': 'continue-button' }, 'CONTINUE');
    this.continueBtn.addEventListener('click', () => this.game.continueEndless());
    const btns = el('div', { class: 'row' });
    btns.style.display = 'flex';
    btns.style.gap = '12px';
    btns.append(this.continueBtn, retry);
    this.overScreen.append(title, this.overStats, btns);

    overlay.append(this.startScreen, this.pauseScreen, this.overScreen);
    if (game.params.debug) {
      this.debugBox = el('div', { class: 'panel debug num' });
      hud.appendChild(this.debugBox);
    }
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
  }

  private onPanelClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    const t = this.game.selectedTurret();
    if (!t) return;
    switch (btn.dataset.act) {
      case 'upgrade':
        if (t.level === 3) this.game.ui.branchPrompt = true;
        else this.game.upgradeTurret(t.id);
        break;
      case 'A': case 'B':
        this.game.chooseBranch(t.id, btn.dataset.act);
        this.game.ui.branchPrompt = false;
        break;
      case 'sell':
        this.game.sellTurret(t.id);
        this.game.ui.selectedPad = null;
        break;
      case 'mode':
        this.game.cycleTargetMode(t.id);
        break;
    }
    this.panelKey = '';
    this.updatePanel(); // reflect the change immediately, not next frame
  }

  /** Feedback for failed commands. */
  onResult(action: string, r: Result): void {
    if (r.ok) return;
    if (action === 'build' && r.reason === 'money') {
      const type = this.game.ui.armed;
      for (const [t, card] of this.cards) {
        if (type && t !== type) continue;
        card.classList.remove('deny');
        void card.offsetWidth;
        card.classList.add('deny');
      }
    }
  }

  handle(events: GameEvent[]): void {
    for (const e of events) {
      if (e.t === 'combo' && e.callout) this.showCallout(e.callout);
      else if (e.t === 'waveStart' && e.boss) this.showCallout('LEVIATHAN');
      else if (e.t === 'waveStart' && e.storm) this.showCallout('SANDSTORM');
    }
  }

  private showCallout(text: string): void {
    this.callout.textContent = text;
    this.callout.classList.add('show');
    this.calloutT = 0.9;
  }

  update(dt: number, debugText?: string): void {
    const s = this.game.state;
    const ui = this.game.ui;
    this.money.set(String(s.money));
    this.core.set(String(s.coreHp));
    this.pips.forEach((p, i) => p.classList.toggle('off', i >= s.coreHp));
    this.wave.set(s.endless ? `WAVE ${s.wave}` : `WAVE ${s.wave} / ${FINAL_WAVE}`);
    this.storm.classList.toggle('hidden', !s.storm);
    const counting = s.countdown > 0 && (s.phase === 'playing' || s.phase === 'countdown');
    this.countdown.set(counting ? `${Math.ceil(s.countdown)}s` : '');
    this.callBtn.disabled = !counting;
    this.callTxt.set(s.phase === 'countdown' ? 'GO' : counting ? `NEXT +${earlyCallBonus(s.countdown)}` : 'NEXT');
    this.speedBtn.textContent = `${this.game.loop.speed}x`;
    this.muteBtn.textContent = ui.muted ? 'MUTED' : 'SND';

    for (const [type, card] of this.cards) {
      card.classList.toggle('poor', TURRETS[type].levels[0].cost > s.money);
      card.classList.toggle('armed', ui.armed === type);
    }
    const a = s.abilities;
    this.cdOrb.style.height = `${(a.orbital.cd / ORBITAL.cooldown) * 100}%`;
    this.cdOver.style.height = `${(a.overcharge.cd / OVERCHARGE.cooldown) * 100}%`;
    this.overBtn.classList.toggle('active', a.overcharge.activeT > 0);
    this.orbitalBtn.classList.toggle('active', ui.targeting === 'orbital');
    const next = CANNON_LEVELS[a.cannon.level];
    this.cannonTxt.set(next ? `L${a.cannon.level} → ${next.cost}` : `L${a.cannon.level} MAX`);
    this.cannonBtn.disabled = !next || next.cost > s.money;

    this.combo.set(s.combo.count >= 3 ? `x${s.combo.count}` : '');
    if (this.calloutT > 0) {
      this.calloutT -= dt;
      if (this.calloutT <= 0) this.callout.classList.remove('show');
    }
    const hint = ui.targeting === 'orbital' ? 'ORBITAL: click ground · RMB cancels'
      : ui.armed ? `BUILD ${TURRETS[ui.armed].name.toUpperCase()}: click a pad` : '';
    this.hint.classList.toggle('hidden', !hint);
    this.hintTxt.set(hint);

    this.updatePanel();

    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.startScreen.classList.toggle('hidden', s.phase !== 'menu');
      const over = s.phase === 'won' || s.phase === 'lost';
      this.overScreen.classList.toggle('hidden', !over);
      if (over) {
        this.overTitle.set(s.phase === 'won' ? 'VICTORY' : 'FORTRESS FALLEN');
        this.continueBtn.classList.toggle('hidden', s.phase !== 'won');
        this.overStats.innerHTML = `<span>WAVE ${s.wave}</span><span>KILLS ${s.stats.kills}</span><span>BEST COMBO ${s.combo.best}</span>`;
      }
    }
    this.pauseScreen.classList.toggle('hidden', !this.game.loop.paused);
    if (this.game.loop.paused) {
      const seed = String(s.seed);
      if (this.pauseScreen.dataset.seed !== seed) { this.pauseScreen.dataset.seed = seed; this.pauseScreen.lastElementChild!.textContent = `seed ${seed}`; }
    }
    if (this.debugBox && debugText !== undefined) this.debugBox.textContent = debugText;
  }

  private statRows(cur: TurretLevelStats, nxt: TurretLevelStats | null): string {
    const row = (label: string, a: number | undefined, b: number | undefined) => {
      if (a === undefined || (a === 0 && !b)) return '';
      const d = b !== undefined && b !== a ? ` <span class="delta">→ ${fmt(b)}</span>` : '';
      return `<span>${label}</span><span class="num">${fmt(a)}${d}</span>`;
    };
    return row('Damage', cur.damage, nxt?.damage) + row('Rate', cur.rate, nxt?.rate) + row('Range', cur.range, nxt?.range)
      + row('Splash', cur.splash, nxt?.splash) + row('Slow', cur.slow !== undefined ? cur.slow * 100 : undefined, nxt?.slow !== undefined ? nxt.slow * 100 : undefined)
      + row('Chains', cur.chains, nxt?.chains);
  }

  private updatePanel(): void {
    const t = this.game.selectedTurret();
    if (!t) {
      if (!this.panel.classList.contains('hidden')) this.panel.classList.add('hidden');
      this.panelKey = '';
      return;
    }
    const s = this.game.state;
    const ui = this.game.ui;
    const def = TURRETS[t.type];
    const cost = t.level < 3 ? upgradeCost(t) : null;
    const key = [t.id, t.level, t.branch, t.mode, s.money >= (cost ?? 0), t.stunT > 0, ui.branchPrompt, Math.round(effectiveRange(s, t))].join('|');
    if (key !== this.panelKey) {
      this.panelKey = key;
      const cur = turretStats(t);
      const nxt = t.level < 3 ? (def.levels as TurretLevelStats[])[t.level]! : null;
      const name = t.branch ? `${def.name} · ${def.branchNames[t.branch]}` : def.name;
      let actions: string;
      if (t.level === 4) actions = `<button disabled data-testid="upgrade-button">MAX</button>`;
      else if (t.level === 3 && ui.branchPrompt) {
        const card = (b: 'A' | 'B') => {
          const st = def.branches[b];
          const c = branchCost(t, b);
          return `<button class="branch" data-act="${b}" data-testid="branch-${b.toLowerCase()}" ${c > s.money ? 'disabled' : ''}><b>${b === 'A' ? 'Z' : 'C'} · ${def.branchNames[b]}</b><span class="num">${c} · dmg ${st.damage} · rate ${st.rate} · rng ${st.range}</span></button>`;
        };
        actions = card('A') + card('B');
      } else if (t.level === 3) {
        actions = `<button data-act="upgrade" data-testid="upgrade-button">BRANCH (U)</button>`;
      } else {
        actions = `<button data-act="upgrade" data-testid="upgrade-button" ${cost! > s.money ? 'disabled' : ''}>UPGRADE <span class="num">${cost}</span></button>`;
      }
      this.panel.innerHTML = `
        <h3><span>${name}</span><span class="num">L${Math.min(t.level, 4)}</span></h3>
        ${t.stunT > 0 ? '<div class="stunned">STUNNED</div>' : ''}
        <div class="stats">${this.statRows(cur, nxt)}</div>
        <div class="row">${actions}</div>
        <div class="row">
          <button data-act="sell" data-testid="sell-button">SELL <span class="num" data-testid="sell-value">${sellValue(t)}</span></button>
          ${t.type !== 'stasis' ? `<button data-act="mode" data-testid="target-mode">${t.mode.toUpperCase()}</button>` : ''}
        </div>`;
      this.panel.classList.remove('hidden');
    }
    const p = this.hooks.turretScreen(t.padId);
    const x = Math.min(window.innerWidth - 240, Math.max(8, p.x + 40));
    const y = Math.min(window.innerHeight - this.panel.offsetHeight - 110, Math.max(70, p.y - 80));
    this.panel.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

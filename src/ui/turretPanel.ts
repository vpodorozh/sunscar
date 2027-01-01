// Contextual turret panel: level pips, stats with next-level deltas, upgrade / branch choice, sell. Target mode has no
// row here (ST-I, owner request): `T` on the keyboard and Y on a pad (in the panel) cycle it, and `modeChanged` lets
// the HUD show the new mode as a brief callout.
import { formatNumber, t as msg, td, upper } from './i18n';
import { TURRETS } from '../sim/data/turrets';
import { branchCost, sellValue, upgradeCost } from '../sim/economy';
import { effectiveRange, turretStats } from '../sim/turrets';
import type { TargetMode, Turret, TurretLevelStats } from '../sim/types';
import type { Game } from '../app/game';
import { el } from './dom';
import { TURRET_ICON } from './icons';
import { glyphHtml } from './glyphs';
import { mechPadRow } from './mechHud';
import { mapOf } from '../sim/map';

const fmt = (n: number) => formatNumber(Math.round(n * 10) / 10, { useGrouping: false, maximumFractionDigits: 1 });
/** Must match the phone breakpoints in styles.css. */
export const PHONE_QUERY = '(pointer: coarse) and (orientation: landscape) and (max-height: 520px), (pointer: coarse) and (orientation: portrait) and (max-width: 520px)';

function dps(st: TurretLevelStats, type: Turret['type']): number {
  let d = st.damage * st.rate;
  if (st.bomblets) d *= st.bomblets.count;
  if (st.salvo) d *= st.salvo;
  if (type === 'arc' && st.chains) {
    let sum = 0, m = 1;
    for (let i = 0; i < st.chains; i++) { sum += m; m *= st.chainFalloff ?? 1; }
    d *= sum;
  }
  return d;
}

export class TurretPanel {
  readonly root: HTMLElement;
  private key = '';
  /** `id:mode` of the selected turret at the last update (a change on the same turret is a mode switch). */
  private modeKey = '';
  private readonly phone = window.matchMedia(PHONE_QUERY);

  /** True while the panel is shown docked as a phone sheet. */
  get isSheet(): boolean {
    return this.phone.matches && !this.root.classList.contains('hidden');
  }

  constructor(private readonly game: Game, private readonly hooks: {
    turretScreen(padId: number): { x: number; y: number };
    ui(kind: 'click' | 'deny'): void;
    /** The selected turret's target mode changed (T / pad Y): show it briefly. */
    modeChanged?(mode: TargetMode): void;
  }) {
    this.root = el('div', { class: 'tpanel hidden', id: 'turret-panel', 'data-testid': 'turret-panel', 'data-focus-scope': 'turret' });
    this.root.addEventListener('click', (e) => this.onClick(e));
  }

  private onClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn || btn.disabled) return;
    const t = this.game.selectedTurret();
    if (!t) return;
    const act = btn.dataset.act;
    switch (act) {
      case 'upgrade':
        if (t.level === 3) { this.game.ui.branchPrompt = true; this.hooks.ui('click'); }
        else this.game.upgradeTurret(t.id);
        break;
      case 'A': case 'B':
        this.game.chooseBranch(t.id, act);
        this.game.ui.branchPrompt = false;
        break;
      case 'sell':
        this.game.sellTurret(t.id);
        this.game.ui.selectedPad = null;
        break;
      case 'close':
        this.game.ui.selectedPad = null;
        this.game.ui.branchPrompt = false;
        break;
    }
    this.key = '';
    this.update(); // reflect immediately
  }

  private statRows(t: Turret, cur: TurretLevelStats, nxt: TurretLevelStats | null): string {
    const row = (label: string, a: number | undefined, b: number | undefined, unit = '') => {
      if (a === undefined || (a === 0 && !b)) return '';
      const up = b !== undefined && b !== a;
      const d = up ? `<span class="delta ${b! > a ? 'up' : 'down'}">${b! > a ? '▲' : '▼'} ${fmt(b!)}${unit}</span>` : '';
      return `<dt>${label}</dt><dd><span class="num">${fmt(a)}${unit}</span>${d}</dd>`;
    };
    const s = this.game.state;
    const range = effectiveRange(s, t);
    const nr = nxt ? nxt.range * (s.storm ? 0.85 : 1) : undefined;
    if (t.type === 'stasis') {
      return row(msg('stats.slow'), (cur.slow ?? 0) * 100, nxt?.slow !== undefined ? nxt.slow * 100 : undefined, '%') + row(msg('stats.range'), range, nr);
    }
    // P3-B rows: mines are damage per blast (no fire rate); the rail shows its pierce count
    if (cur.mines) {
      return row(msg('stats.dmg'), cur.damage, nxt?.damage) + row(msg('stats.mines'), cur.mines.cap, nxt?.mines?.cap) + row(msg('stats.splash'), cur.splash, nxt?.splash)
        + row(msg('stats.range'), range, nr) + row(msg('stats.tremor'), cur.tremorRadius, nxt?.tremorRadius);
    }
    if (cur.pierce) {
      return row(msg('stats.dps'), Math.round(dps(cur, t.type)), nxt ? Math.round(dps(nxt, t.type)) : undefined)
        + row(msg('stats.dmg'), cur.damage, nxt?.damage) + row(msg('stats.pierce'), cur.pierce, nxt?.pierce) + row(msg('stats.rate'), cur.rate, nxt?.rate, msg('unit.perSec'))
        + row(msg('stats.range'), range, nr) + row(msg('stats.burn'), cur.strip?.dps, nxt?.strip?.dps, msg('unit.perSec'));
    }
    return row(msg('stats.dps'), Math.round(dps(cur, t.type)), nxt ? Math.round(dps(nxt, t.type)) : undefined)
      + row(msg('stats.dmg'), cur.damage, nxt?.damage) + row(msg('stats.rate'), cur.rate, nxt?.rate, msg('unit.perSec')) + row(msg('stats.range'), range, nr)
      + row(msg('stats.splash'), cur.splash, nxt?.splash) + row(msg('stats.chain'), cur.chains, nxt?.chains);
  }

  private branchSummary(type: Turret['type'], b: 'A' | 'B'): string {
    const st = TURRETS[type].branches[b];
    const bits: string[] = [];
    if (st.spinUp) bits.push(msg('branch.spinUp'));
    if (st.armorPierce && type === 'pulse') bits.push(msg('branch.ap', { n: st.armorPierce * 100 }));
    if (st.bomblets) bits.push(msg('branch.bomblets', { n: st.bomblets.count }));
    if (st.stun) bits.push(msg('branch.stun', { n: fmt(st.stun) }));
    if (st.chainFalloff === 1) bits.push(msg('branch.noFalloff'));
    if (st.overload) bits.push(msg('branch.overload'));
    if (st.ramp) bits.push(msg('branch.ramp'));
    if (type === 'lance' && b === 'A') bits.push(msg('branch.megaPierce'));
    if (st.salvo) bits.push(msg('branch.seekers', { n: st.salvo }));
    if (st.airMult && st.airMult > 2.5) bits.push(msg('branch.air', { n: fmt(st.airMult) }));
    if (st.cryoPulse) bits.push(msg('branch.cryo'));
    if (st.resonance) bits.push(msg('branch.resonance'));
    // phase-3 stat fields (P3-0, data-driven so P3-B never edits this file)
    if (st.pierce) bits.push(msg('branch.pierce', { n: st.pierce }));
    if (st.strip) bits.push(msg('branch.strip'));
    if (st.mines) bits.push(msg('branch.mines', { n: st.mines.cap }));
    if (st.tremorRadius) bits.push(msg('branch.surface'));
    const blurb = TURRETS[type].branchBlurb?.[b];
    if (blurb) bits.push(td(`turret.${type}.${b.toLowerCase()}Blurb`, blurb));
    const core = type === 'stasis' ? msg('branch.rng', { n: fmt(st.range) }) : msg('branch.dps', { n: Math.round(dps(st, type)), m: fmt(st.range) });
    return `${core}${bits.length ? ' · ' + bits.join(' · ') : ''}`;
  }

  update(): void {
    const t = this.game.selectedTurret();
    if (!t) {
      // the DOM class, not the key: a click handler resets the key before calling update()
      this.root.classList.add('hidden');
      this.key = '';
      this.modeKey = '';
      return;
    }
    const modeKey = `${t.id}:${t.mode}`;
    if (this.modeKey !== modeKey) {
      if (this.modeKey.startsWith(`${t.id}:`) && t.type !== 'stasis') this.hooks.modeChanged?.(t.mode);
      this.modeKey = modeKey;
    }
    const s = this.game.state;
    const ui = this.game.ui;
    const def = TURRETS[t.type];
    const cost = t.level < 3 ? upgradeCost(s, t) : null;
    const afford = cost === null ? true : s.money >= cost;
    const bA = t.level === 3 ? s.money >= branchCost(s, t, 'A') : false;
    const bB = t.level === 3 ? s.money >= branchCost(s, t, 'B') : false;
    const mech = mechPadRow(s, mapOf(s).mechanic, t.padId); // MAPS2 pad bonus row (text only)
    const key = [t.id, t.level, t.branch, afford, bA, bB, t.stunT > 0, ui.branchPrompt, s.storm, sellValue(s, t), mech].join('|');
    if (key !== this.key) {
      const fresh = this.key === '' || !this.key.startsWith(`${t.id}|`);
      this.key = key;
      const cur = turretStats(t);
      const nxt = t.level < 3 ? (def.levels as TurretLevelStats[])[t.level]! : null;
      const sub = t.branch ? upper(td(`turret.${t.type}.${t.branch.toLowerCase()}`, def.branchNames[t.branch])) : `MK ${t.level}`;
      const pips = [1, 2, 3, 4].map((i) => `<i class="${i <= t.level ? 'on' : ''} ${i === 4 ? 'br' : ''}"></i>`).join('');
      let actions: string;
      if (t.level === 4) actions = `<button class="act max" disabled data-testid="upgrade-button">${msg('panel.maxLevel')}</button>`;
      else if (t.level === 3 && ui.branchPrompt) {
        const card = (b: 'A' | 'B') => {
          const c = branchCost(s, t, b);
          return `<button class="branch b${b}" data-act="${b}" data-testid="branch-${b.toLowerCase()}" ${c > s.money ? 'disabled' : ''}>
            <span class="bk">${glyphHtml(b === 'A' ? 'branchA' : 'branchB')}${upper(td(`turret.${t.type}.${b.toLowerCase()}`, def.branchNames[b]))}</span>
            <span class="bs">${this.branchSummary(t.type, b)}</span>
            <span class="bc num">${c}</span></button>`;
        };
        actions = `<div class="branches">${card('A')}${card('B')}</div>`;
      } else if (t.level === 3) {
        actions = `<button class="act" data-act="upgrade" data-testid="upgrade-button">${glyphHtml('upgrade')}${msg('panel.chooseBranch')}</button>`;
      } else {
        actions = `<button class="act" data-act="upgrade" data-testid="upgrade-button" ${afford ? '' : 'disabled'}>${glyphHtml('upgrade')}${msg('panel.upgrade')}<span class="cost num">${cost}</span></button>`;
      }
      this.root.innerHTML = `
        <header>
          <span class="ico">${TURRET_ICON[t.type]}</span>
          <span class="tt"><b>${upper(td(`turret.${t.type}.name`, def.name))}</b><small>${sub}</small></span>
          <span class="lv num">L${Math.min(t.level, 4)}</span>
          <button class="x" data-act="close" aria-label="${msg('common.close')}">×</button>
        </header>
        <div class="pips">${pips}</div>
        ${t.stunT > 0 ? `<div class="stunned">${msg('panel.stunned')}</div>` : ''}
        ${mech ? '<div class="mechrow" data-testid="mech-row"></div>' : ''}
        <dl class="stats">${this.statRows(t, cur, nxt)}</dl>
        ${actions}
        <div class="row">
          <button class="sell" data-act="sell" data-testid="sell-button">${glyphHtml('sell')}${msg('panel.sell')} <span class="num" data-testid="sell-value">${sellValue(s, t)}</span></button>
        </div>`;
      const mechEl = this.root.querySelector<HTMLElement>('.mechrow');
      if (mechEl) mechEl.textContent = mech; // MAPS2: text only, never markup
      this.root.classList.remove('hidden');
      if (fresh) { this.root.classList.remove('pop'); void this.root.offsetWidth; this.root.classList.add('pop'); }
    }
    if (this.phone.matches) {
      if (this.root.style.transform) this.root.style.transform = '';
      return;
    }
    const p = this.hooks.turretScreen(t.padId);
    const w = 272;
    const h = this.root.offsetHeight || 260;
    let x = p.x + 56;
    if (x + w > window.innerWidth - 12) x = p.x - w - 56;
    const y = Math.min(window.innerHeight - h - 120, Math.max(86, p.y - h * 0.5));
    this.root.style.transform = `translate3d(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px, 0)`;
  }
}

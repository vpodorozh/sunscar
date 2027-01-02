// Replay link card (start screen `daily` slot) and the playback bar (PHASE4 §P4-C). DOM only: data comes from
// features/replay.ts. Everything decoded from a link is rendered with el()/textContent, and only after validation
// (ids are checked against the known lists, numbers are bounded integers).
import { t, type MsgId } from './i18n';
import { mapName, runLabel } from './names';
import { genSeedOf } from '../sim/map';
import type { DifficultyId, LengthId, MapId, MutatorId, PerkId } from '../sim/types';
import { el, Flag, Text } from './dom';
import { formatScore } from './scoreCard';
import './css/watch.css';

const STATUS = {
  reading: 'replay.reading', verifying: 'replay.verifying', verified: 'replay.verified', mismatch: 'replay.mismatch',
  older: 'replay.older', newer: 'replay.newer', unreadable: 'replay.unreadable', unsupported: 'replay.unsupported',
  daily: 'replay.notDaily', operation: 'replay.notOperation',
} as const satisfies Record<string, MsgId>;

export type ReplayStatus = keyof typeof STATUS;

export interface ReplayView {
  map: MapId;
  /** P4-F: generator seed of a 'gen' map. */
  mapSeed?: number;
  length: LengthId;
  difficulty: DifficultyId;
  mutators: readonly MutatorId[];
  /** Arsenal perks of a non-daily run (dailies are perk-free by rule). */
  perks: readonly PerkId[];
  score: number;
  daily?: number;
  /** Weekly Operation week label ('2027-W03'), only once the replay is bound to that week's operation. */
  operation?: string;
  /** CAMPAIGN: the mission's (localized) name for a mission replay; shown in place of the run label. */
  mission?: string;
}

export class ReplayPanel {
  readonly root: HTMLElement;
  private readonly title: Text;
  private readonly meta: Text;
  private readonly status: HTMLElement;
  private readonly statusText: Text;
  private readonly note: Text;
  readonly watchBtn: HTMLButtonElement;
  readonly beatBtn: HTMLButtonElement;
  private readonly hidden: Flag;

  constructor(onWatch: () => void, onBeat: () => void) {
    this.root = el('section', { class: 'replay-card', 'data-testid': 'replay-panel', 'aria-label': t('replay.head') });
    this.hidden = new Flag(this.root, 'hidden');
    const title = el('b', { class: 'num rp-title' }, t('replay.head'));
    const meta = el('span', { class: 'micro rp-meta' });
    this.status = el('span', { class: 'rp-status micro', 'data-testid': 'replay-status', role: 'status', 'aria-live': 'polite' });
    const note = el('span', { class: 'micro rp-note', 'data-testid': 'replay-note' });
    this.title = new Text(title);
    this.meta = new Text(meta);
    this.statusText = new Text(this.status);
    this.note = new Text(note);
    this.watchBtn = el('button', { class: 'ghost', 'data-testid': 'replay-watch', disabled: '' }, t('replay.watch'));
    this.beatBtn = el('button', { class: 'ghost', 'data-testid': 'replay-beat', disabled: '' }, t('replay.beat'));
    this.watchBtn.addEventListener('click', onWatch);
    this.beatBtn.addEventListener('click', onBeat);
    const row = el('div', { class: 'rp-btns' });
    row.append(this.watchBtn, this.beatBtn);
    this.root.append(title, meta, this.status, note, row);
    this.setStatus('reading');
  }

  setInfo(v: ReplayView): void {
    this.title.set(`${t('replay.head')} · ${formatScore(v.score)}`);
    const where = v.daily !== undefined ? t('replay.daily', { n: v.daily + 1 })
      : v.operation !== undefined ? `${t('replay.operation', { week: v.operation })} · ${mapName(v.map, v.map === 'gen' ? genSeedOf(v.mapSeed) : undefined)}`
      : mapName(v.map, v.map === 'gen' ? genSeedOf(v.mapSeed) : undefined);
    this.meta.set(v.mission !== undefined ? `${v.mission} · ${where}` : `${where} · ${runLabel(v.length, v.difficulty, v.mutators, v.perks)}`);
  }

  /** `stars` (CAMPAIGN §4.5): a verified mission replay shows the stars it earned instead of the wave. */
  setStatus(st: ReplayStatus, wave?: number, stars?: number): void {
    const n = stars === undefined ? -1 : Math.max(0, Math.min(3, Math.floor(stars)));
    this.statusText.set(st === 'verified' && n >= 0 ? `${t(STATUS[st])} · ${'★'.repeat(n)}${'☆'.repeat(3 - n)}`
      : wave !== undefined && st === 'verified' ? `${t(STATUS[st])} · ${t('replay.wave', { n: wave })}` : t(STATUS[st]));
    this.status.dataset.state = st;
  }

  setAdded(on: boolean): void { this.note.set(on ? t('replay.added') : ''); }

  setButtons(watch: boolean, beat: boolean): void {
    this.watchBtn.disabled = !watch;
    this.beatBtn.disabled = !beat;
  }

  setVisible(on: boolean): void { this.hidden.set(!on); }
}

/** Top bar while a replay plays: label + EXIT (touch, mouse, keyboard: a native button). */
export class WatchBar {
  readonly root: HTMLElement;
  private readonly label: Text;
  private readonly hidden: Flag;

  constructor(parent: HTMLElement, onExit: () => void) {
    this.root = el('div', { class: 'watch-bar hidden', 'data-testid': 'watch-bar', role: 'region', 'aria-label': t('replay.head') });
    this.hidden = new Flag(this.root, 'hidden');
    const label = el('b', { class: 'micro' });
    this.label = new Text(label);
    const exit = el('button', { class: 'ghost', 'data-testid': 'watch-exit' }, t('replay.exit'));
    exit.addEventListener('click', onExit);
    this.root.append(label, exit);
    parent.append(this.root);
  }

  update(on: boolean, speed: number): void {
    this.hidden.set(!on);
    if (on) this.label.set(t('replay.bar', { n: speed }));
  }
}

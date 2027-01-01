// Replay link card (start screen `daily` slot) and the playback bar (PHASE4 §P4-C). DOM only: data comes from
// features/replay.ts. Everything decoded from a link is rendered with el()/textContent, and only after validation
// (ids are checked against the known lists, numbers are bounded integers).
import { getMap } from '../sim/map';
import type { DifficultyId, LengthId, MapId, MutatorId, PerkId } from '../sim/types';
import { el, Flag, Text } from './dom';
import { formatScore } from './scoreCard';
import './css/watch.css';

const S = {
  head: 'REPLAY',
  daily: (n: number) => `DAILY #${n + 1}`,
  wave: (w: number) => `WAVE ${w}`,
  watch: 'WATCH',
  beat: 'BEAT IT',
  exit: 'EXIT REPLAY',
  bar: (speed: number) => `REPLAY · ×${speed}`,
  status: {
    reading: 'READING…',
    verifying: 'VERIFYING…',
    verified: 'VERIFIED',
    mismatch: 'UNVERIFIED',
    older: 'UNVERIFIED · OLDER VERSION',
    newer: 'UNVERIFIED · NEWER VERSION',
    unreadable: 'UNVERIFIED · UNREADABLE LINK',
    unsupported: 'UNVERIFIED · NOT SUPPORTED HERE',
    daily: 'UNVERIFIED · NOT THAT DAY\u2019S DAILY',
  },
  added: 'ADDED TO RIVALS',
} as const;

export type ReplayStatus = keyof typeof S.status;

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
    this.root = el('section', { class: 'replay-card', 'data-testid': 'replay-panel', 'aria-label': S.head });
    this.hidden = new Flag(this.root, 'hidden');
    const title = el('b', { class: 'num rp-title' }, S.head);
    const meta = el('span', { class: 'micro rp-meta' });
    this.status = el('span', { class: 'rp-status micro', 'data-testid': 'replay-status', role: 'status', 'aria-live': 'polite' });
    const note = el('span', { class: 'micro rp-note', 'data-testid': 'replay-note' });
    this.title = new Text(title);
    this.meta = new Text(meta);
    this.statusText = new Text(this.status);
    this.note = new Text(note);
    this.watchBtn = el('button', { class: 'ghost', 'data-testid': 'replay-watch', disabled: '' }, S.watch);
    this.beatBtn = el('button', { class: 'ghost', 'data-testid': 'replay-beat', disabled: '' }, S.beat);
    this.watchBtn.addEventListener('click', onWatch);
    this.beatBtn.addEventListener('click', onBeat);
    const row = el('div', { class: 'rp-btns' });
    row.append(this.watchBtn, this.beatBtn);
    this.root.append(title, meta, this.status, note, row);
    this.setStatus('reading');
  }

  setInfo(v: ReplayView): void {
    this.title.set(`${S.head} · ${formatScore(v.score)}`);
    const where = v.daily !== undefined ? S.daily(v.daily) : getMap(v.map, v.mapSeed).name;
    const muts = v.mutators.length ? ` · ${v.mutators.join(' ').toUpperCase()}` : '';
    const perks = v.perks.length ? ` · PERKS ${v.perks.join(' ').toUpperCase()}` : '';
    this.meta.set(`${where} · ${v.length.toUpperCase()} · ${v.difficulty.toUpperCase()}${muts}${perks}`);
  }

  setStatus(st: ReplayStatus, wave?: number): void {
    this.statusText.set(wave !== undefined && st === 'verified' ? `${S.status[st]} · ${S.wave(wave)}` : S.status[st]);
    this.status.dataset.state = st;
  }

  setAdded(on: boolean): void { this.note.set(on ? S.added : ''); }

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
    this.root = el('div', { class: 'watch-bar hidden', 'data-testid': 'watch-bar', role: 'region', 'aria-label': S.head });
    this.hidden = new Flag(this.root, 'hidden');
    const label = el('b', { class: 'micro' });
    this.label = new Text(label);
    const exit = el('button', { class: 'ghost', 'data-testid': 'watch-exit' }, S.exit);
    exit.addEventListener('click', onExit);
    this.root.append(label, exit);
    parent.append(this.root);
  }

  update(on: boolean, speed: number): void {
    this.hidden.set(!on);
    if (on) this.label.set(S.bar(speed));
  }
}

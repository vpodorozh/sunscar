// Onboarding ghosts (roadmap 1.4, PHASE1 P1-B): a ground ring that says HOLD/CLICK TO FIRE, a build arrow over a pad,
// an upgrade chevron over a turret and an orbital reticle over a cluster. Pure view: features/coach.ts decides what
// shows and where. Everything is pointer-events:none (`.passive`), positioned with transforms only.
import { t } from './i18n';
import { el, elHtml, Text } from './dom';
import './css/coach.css';

export type GhostId = 'hold' | 'build' | 'upgrade' | 'orbital';

export interface Point { x: number; y: number }

class Ghost {
  readonly node: HTMLElement;
  private shown: boolean | null = null;
  private lastX = NaN;
  private lastY = NaN;

  constructor(id: GhostId, html: string) {
    this.node = elHtml('div', { class: `coach-ghost coach-${id} hidden`, 'data-testid': `coach-${id}`, 'aria-hidden': 'true' }, html); // static constants
  }

  /** Show at a screen point (CSS px), or hide with null. Writes only on change. */
  set(p: Point | null): void {
    const on = p !== null;
    if (on !== this.shown) { this.shown = on; this.node.classList.toggle('hidden', !on); }
    if (!p) return;
    const x = Math.round(p.x), y = Math.round(p.y);
    if (x === this.lastX && y === this.lastY) return;
    this.lastX = x; this.lastY = y;
    this.node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  get visible(): boolean { return this.shown === true; }
}

export class CoachLayer {
  readonly root: HTMLElement;
  readonly hold: Ghost;
  readonly build: Ghost;
  readonly upgrade: Ghost;
  readonly orbital: Ghost;
  private readonly holdLabel: Text;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'coach-layer passive', 'data-testid': 'coach-layer' });
    this.hold = new Ghost('hold', '<span class="coach-ring"></span><span class="coach-ring coach-ring-2"></span><span class="coach-label"></span>');
    this.holdLabel = new Text(this.hold.node.querySelector<HTMLElement>('.coach-label')!);
    this.build = new Ghost('build', '<span class="coach-arrow"></span>');
    this.upgrade = new Ghost('upgrade', '<span class="coach-chev"></span><span class="coach-chev"></span>');
    this.orbital = new Ghost('orbital', '<span class="coach-reticle"></span>');
    this.root.append(this.hold.node, this.build.node, this.upgrade.node, this.orbital.node);
    // first child: every HUD block paints above the ghosts
    parent.prepend(this.root);
  }

  /** Prompt copy by input mode: 'touch' HOLD, 'pad' HOLD RT, else CLICK. */
  setHoldLabel(mode: string | undefined): void { this.holdLabel.set(t(mode === 'pad' ? 'pad.coach.hold' : mode === 'touch' ? 'coach.hold' : 'coach.click')); }

  hideAll(): void {
    this.hold.set(null); this.build.set(null); this.upgrade.set(null); this.orbital.set(null);
  }
}

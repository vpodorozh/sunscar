// Focus scopes (ST-B, STEAM.md §3.3): a priority-ordered list; the first open scope is the top of the stack and traps
// navigation. Scopes know their root, their initial target, a `back` action (B / Escape) and an optional `shoulder`
// action (LB / RB). The manager remembers the focus of a scope that another scope covers and restores it when the
// cover closes, and puts focus back on a target when the focused control disappears ("never lost").
import { pickInDirection, type NavDir } from './engine';
import { findBySignature, focusEl, focusTargets, isUsable, signature, toRect, visibleRect } from './dom';

export interface FocusScope {
  id: string;
  /** The scope's root element, or null when it does not exist (yet). */
  root(): HTMLElement | null;
  /** Shown right now. */
  open(): boolean;
  /** Preferred first target (a `[data-focus-initial]` inside the root wins over this). */
  initial?(root: HTMLElement): HTMLElement | null;
  back?(): void;
  shoulder?(dir: -1 | 1, focused: HTMLElement | null): void;
  /** Driven by the pad only (arrow keys in keyboard mode leave it alone): the turret panel. */
  padOnly?: boolean;
}

interface Memory { el: HTMLElement | null; sig: string }

export class FocusManager {
  private current: FocusScope | null = null;
  private readonly memory = new Map<string, Memory>();

  constructor(private readonly scopes: readonly FocusScope[]) {}

  /** The top open scope (first in priority order), live. */
  active(): FocusScope | null {
    for (const s of this.scopes) if (s.root() && s.open()) return s;
    return null;
  }

  /** The scope seen at the last sync(). */
  get scope(): FocusScope | null { return this.current; }

  targets(s: FocusScope | null = this.current): HTMLElement[] {
    const r = s?.root();
    return r ? focusTargets(r) : [];
  }

  /** Focused element if it is a usable target inside the scope. */
  focused(s: FocusScope | null = this.current): HTMLElement | null {
    const r = s?.root();
    const a = document.activeElement as HTMLElement | null;
    if (!r || !a || a === document.body || !r.contains(a) || !isUsable(a)) return null;
    return a;
  }

  initialTarget(s: FocusScope | null = this.current): HTMLElement | null {
    const r = s?.root();
    if (!s || !r) return null;
    const marked = Array.from(r.querySelectorAll<HTMLElement>('[data-focus-initial]')).find(isUsable);
    if (marked) return marked;
    const pref = s.initial?.(r);
    if (pref && isUsable(pref)) return pref;
    return this.targets(s)[0] ?? null;
  }

  focusInitial(): HTMLElement | null {
    const t = this.initialTarget();
    if (t) focusEl(t);
    return t;
  }

  /**
   * Once per frame. Tracks scope changes (remembers the covered scope's focus, restores it when uncovered, blurs a
   * control left behind in a closed scope) and, with `manage` (pad mode), keeps focus on a live target.
   */
  sync(manage: boolean): FocusScope | null {
    const next = this.active();
    // a covered scope that closed meanwhile starts fresh next time (START / RETRY are initial again)
    for (const id of this.memory.keys()) {
      const sc = this.scopes.find((x) => x.id === id);
      if (!sc || !sc.root() || !sc.open()) this.memory.delete(id);
    }
    const prev = this.current;
    if (next !== prev) {
      if (prev) {
        const a = document.activeElement as HTMLElement | null;
        const pr = prev.root();
        if (!prev.open()) {
          this.memory.delete(prev.id);
          if (a && pr?.contains(a) && manage) a.blur();
        }
      }
      this.current = next;
      this.lostSig = '';
      if (next && manage) this.restore(next);
      this.remember();
      return next;
    }
    if (next && manage && !this.focused(next)) this.restore(next);
    this.remember();
    return next;
  }

  /** Signature of the focused control, kept across frames so a re-rendered replacement gets focus back. */
  private remember(): void {
    const a = this.focused();
    if (!a || !this.current) return;
    this.lostSig = signature(a);
    this.memory.set(this.current.id, { el: a, sig: this.lostSig });
  }

  private restore(s: FocusScope): void {
    const r = s.root();
    if (!r) return;
    if (this.focused(s)) return; // the scope's own code already put focus back (settings / Arsenal return to the opener)
    const mem = this.memory.get(s.id);
    if (mem) {
      this.memory.delete(s.id);
      if (mem.el && r.contains(mem.el) && isUsable(mem.el)) { focusEl(mem.el); return; }
      const again = findBySignature(r, mem.sig);
      if (again) { focusEl(again); return; }
    }
    // the same control after a re-render (turret panel swaps its innerHTML)
    if (this.lostSig) {
      const again = findBySignature(r, this.lostSig);
      if (again) { focusEl(again); return; }
    }
    this.focusInitial();
  }

  private lostSig = '';

  /** Spatial move in the current scope. Nothing focused: focus the initial target. Returns true when focus moved. */
  move(dir: NavDir): boolean {
    const from = this.focused();
    if (!from) return !!this.focusInitial();
    const fr = visibleRect(from);
    if (!fr) return !!this.focusInitial();
    const cands = this.targets().filter((n) => n !== from);
    const rects = cands.map((n) => toRect(visibleRect(n)!));
    const i = pickInDirection(toRect(fr), dir, rects);
    if (i < 0) return false;
    focusEl(cands[i]!);
    return true;
  }
}

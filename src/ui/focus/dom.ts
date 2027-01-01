// DOM side of the focus system (ST-B, STEAM.md §3.3): which elements are focus targets, their rectangles, and moving
// real DOM focus so existing `:focus-visible` styles and key handlers keep working.
import type { Rect } from './engine';

export const FOCUS_SELECTOR = 'button, a[href], input, select, textarea, [data-focusable], [tabindex]:not([tabindex^="-"])';

/** The rectangle a control is seen at: visually hidden inputs (1 px switches, radios) use their label's box. */
export function visibleRect(n: HTMLElement): DOMRect | null {
  let r = n.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) {
    const lab = n.closest('label');
    if (!lab) return null;
    r = lab.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
  }
  return r;
}

export function isUsable(n: HTMLElement): boolean {
  if ((n as HTMLButtonElement).disabled) return false;
  if (n.closest('[inert]') || n.closest('[hidden]') || n.closest('.hidden')) return false;
  if (n.getAttribute('aria-hidden') === 'true' && n.tabIndex < 0) return false;
  if (!visibleRect(n)) return false;
  const cs = getComputedStyle(n);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}

/** Visible, enabled focus targets inside `root` (document order). */
export function focusTargets(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUS_SELECTOR)).filter(isUsable);
}

export function toRect(r: DOMRect): Rect { return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }

/** Move real focus without the browser's scroll jump, then bring the control into view inside its scroller. */
export function focusEl(n: HTMLElement): void {
  try { n.focus({ preventScroll: true, focusVisible: true } as FocusOptions); } catch { n.focus(); }
  const target = n.getBoundingClientRect().width < 4 ? n.closest('label') ?? n : n;
  target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

/** A key that finds "the same" control again after its panel re-rendered (turret panel innerHTML swaps). */
export function signature(n: HTMLElement): string {
  return n.dataset.testid ? `t:${n.dataset.testid}` : n.dataset.act ? `a:${n.dataset.act}:${n.dataset.mode ?? ''}` : n.id ? `i:${n.id}` : '';
}

export function findBySignature(root: HTMLElement, sig: string): HTMLElement | null {
  if (!sig) return null;
  return focusTargets(root).find((n) => signature(n) === sig) ?? null;
}

/** Nearest scrollable ancestor of `n` up to (and including) `root`; else the first scrollable descendant of root. */
export function scrollerFor(n: HTMLElement | null, root: HTMLElement): HTMLElement | null {
  const scrolls = (e: HTMLElement) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
  for (let e = n; e; e = e.parentElement) {
    if (scrolls(e)) return e;
    if (e === root) break;
  }
  const all = root.querySelectorAll<HTMLElement>('*');
  for (const e of all) if (scrolls(e)) return e;
  return null;
}

/** Step a range input or a select by one; fires input / change like a user edit. */
export function stepControl(n: HTMLElement, dir: -1 | 1): boolean {
  if (n instanceof HTMLInputElement && n.type === 'range') {
    const before = n.value;
    if (dir > 0) n.stepUp(); else n.stepDown();
    if (n.value !== before) {
      n.dispatchEvent(new Event('input', { bubbles: true }));
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  if (n instanceof HTMLSelectElement) {
    const i = Math.min(n.options.length - 1, Math.max(0, n.selectedIndex + dir));
    if (i !== n.selectedIndex) {
      n.selectedIndex = i;
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  return false;
}

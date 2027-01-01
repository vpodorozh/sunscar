// Portal hygiene (roadmap 1.6, PHASE1 P1-D): removes the boot splash on the first frame and, inside an iframe,
// pauses on focus loss and keeps keys and the wheel from scrolling the host page.
import '../../ui/css/portal.css';
import type { Feature } from '../features';

const SCROLL_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function isEditable(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
    || (t instanceof HTMLElement && t.isContentEditable);
}

/** True when some element between `from` and `root` can still scroll by `dy`, so the wheel stays inside the game. */
function scrollsInside(from: Element | null, root: Element, dy: number): boolean {
  for (let n = from; n && n !== root; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight || !/auto|scroll/.test(getComputedStyle(n).overflowY)) continue;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
  }
  return false;
}

export default {
  id: 'embed',
  init({ game, params, overlay, onFrame }) {
    let boot = document.getElementById('boot');
    onFrame(() => {
      boot?.remove();
      boot = null;
    });

    if (window.self === window.top) return;
    window.addEventListener('blur', () => {
      const ph = game.state.phase;
      if (!params.autoplay && (ph === 'playing' || ph === 'countdown')) game.pause(true);
    });
    window.addEventListener('keydown', (e) => {
      if (SCROLL_KEYS.has(e.key) && !isEditable(e.target)) e.preventDefault();
    });
    overlay.addEventListener('wheel', (e) => {
      if (!scrollsInside(e.target as Element, overlay, e.deltaY)) e.preventDefault();
    }, { passive: false });
  },
} satisfies Feature;

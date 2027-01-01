// Slot containers (OVERVIEW C-2): features mount UI into named, fixed slots; empty slots collapse via CSS.
import { el } from '../dom';

export interface ScreenHandle<S extends string = string> {
  root: HTMLElement;
  /** The container for a named slot. Throws on an id the screen does not have. */
  slot(id: S): HTMLElement;
}

export function makeSlot(id: string): HTMLElement {
  return el('div', { class: 'slot', 'data-slot': id });
}

export class SlotMap<S extends string> {
  private readonly map = new Map<string, HTMLElement>();
  constructor(screen: string, ids: readonly S[]) {
    for (const id of ids) {
      const node = makeSlot(id);
      node.dataset.screen = screen;
      this.map.set(id, node);
    }
  }
  get(id: S): HTMLElement {
    const n = this.map.get(id);
    if (!n) throw new Error(`unknown slot '${id}'`);
    return n;
  }
}

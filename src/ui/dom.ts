// Tiny DOM helpers: element factory and change-only text setters (no layout thrash).

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** Sets textContent only when it changed. */
export class Text {
  private last: string | null = null;
  constructor(readonly node: HTMLElement) {}
  set(v: string): void {
    if (v !== this.last) { this.last = v; this.node.textContent = v; }
  }
}

/** Toggles a class only when the state changes. */
export class Flag {
  private last: boolean | null = null;
  constructor(readonly node: HTMLElement, readonly cls: string) {}
  set(on: boolean): void {
    if (on !== this.last) { this.last = on; this.node.classList.toggle(this.cls, on); }
  }
}

/** Restart a CSS animation class. */
export function retrigger(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

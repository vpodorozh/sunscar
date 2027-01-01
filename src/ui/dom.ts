// Tiny DOM helpers: element factory and change-only text setters (no layout thrash).

function make<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string>): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  return e;
}

/** Element factory. The third argument is plain TEXT (textContent): safe for any data, including profile/URL values. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = make(tag, attrs);
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * Element factory with TRUSTED markup. Only for static constants (icons, glyphs, kbd hints) and sim-derived numbers.
 * Never pass profile, import-code, URL or other user-controlled strings here — use `el()` or `esc()`.
 */
export function elHtml<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string>, trustedHtml: string): HTMLElementTagNameMap[K] {
  const e = make(tag, attrs);
  e.innerHTML = trustedHtml;
  return e;
}

/** HTML-escape a value for interpolation into trusted markup. */
export function esc(v: unknown): string {
  return String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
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

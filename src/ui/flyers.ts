// Kill-reward numbers and sell coins that fly to the Solite counter (pooled DOM, transform-only).

interface Fly { el: HTMLDivElement; x0: number; y0: number; t: number; dur: number; active: boolean; arc: number }

export class Flyers {
  private pool: Fly[] = [];
  private target = { x: 60, y: 60 };

  constructor(root: HTMLElement, n = 24) {
    const layer = document.createElement('div');
    layer.className = 'fly-layer';
    root.appendChild(layer);
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 'fly';
      el.style.opacity = '0';
      layer.appendChild(el);
      this.pool.push({ el, x0: 0, y0: 0, t: 0, dur: 0.35, active: false, arc: 0 });
    }
  }

  setTarget(x: number, y: number): void { this.target.x = x; this.target.y = y; }

  /** Launch from screen point. Returns false if the pool is exhausted. */
  launch(x: number, y: number, text: string, cls: string, dur = 0.35): boolean {
    const f = this.pool.find((p) => !p.active);
    if (!f) return false;
    f.active = true; f.x0 = x; f.y0 = y; f.t = 0; f.dur = dur; f.arc = (Math.random() - 0.5) * 80;
    f.el.className = `fly ${cls}`;
    f.el.textContent = text;
    return true;
  }

  update(dt: number): number {
    let arrived = 0;
    for (const f of this.pool) {
      if (!f.active) continue;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const e = k * k * (3 - 2 * k);
      const x = f.x0 + (this.target.x - f.x0) * e + Math.sin(k * Math.PI) * f.arc;
      const y = f.y0 + (this.target.y - f.y0) * e - Math.sin(k * Math.PI) * 40;
      const s = 1 + Math.sin(k * Math.PI) * 0.3 - k * 0.3;
      f.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(3)})`;
      f.el.style.opacity = k < 0.1 ? String(k * 10) : '1';
      if (k >= 1) { f.active = false; f.el.style.opacity = '0'; arrived++; }
    }
    return arrived;
  }

  clear(): void { for (const f of this.pool) { f.active = false; f.el.style.opacity = '0'; } }
}

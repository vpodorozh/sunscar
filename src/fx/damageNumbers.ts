// Pooled DOM damage numbers (48), aggregated per enemy per 120 ms, rise 2 u over 0.6 s;
// size scales with log(damage); overkill = orange, 1.6×. Transform-only updates.

interface Num {
  el: HTMLDivElement; id: number; x: number; y: number; z: number; dmg: number; shown: number;
  age: number; agg: number; overkill: boolean; active: boolean; shield: boolean; jx: number;
}

const LIFE = 0.6;
const AGG = 0.12;

export class DamageNumbers {
  private pool: Num[] = [];
  private byId = new Map<number, Num>();
  private pt = { x: 0, y: 0 };
  private on = true;

  constructor(root: HTMLElement, private readonly project: (x: number, y: number, z: number, out: { x: number; y: number }) => boolean, n = 48) {
    const layer = document.createElement('div');
    layer.className = 'dmg-layer';
    root.appendChild(layer);
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 'dmg';
      el.style.opacity = '0';
      layer.appendChild(el);
      this.pool.push({ el, id: -1, x: 0, y: 0, z: 0, dmg: 0, shown: -1, age: LIFE, agg: 0, overkill: false, active: false, shield: false, jx: 0 });
    }
  }

  get enabled(): boolean { return this.on; }

  /** Disabled: add() is a no-op and numbers already on screen are hidden. */
  set enabled(v: boolean) {
    this.on = v;
    if (!v) this.clear();
  }

  add(id: number, x: number, y: number, z: number, dmg: number, shield: boolean, overkill = false): void {
    if (!this.enabled || dmg <= 0) return;
    const cur = this.byId.get(id);
    if (cur && cur.active && cur.agg < AGG) {
      cur.dmg += dmg;
      cur.x = x; cur.z = z;
      cur.overkill = cur.overkill || overkill;
      return;
    }
    // take a free slot, else the oldest
    let slot: Num | null = null;
    let oldest: Num | null = null;
    for (const n of this.pool) {
      if (!n.active) { slot = n; break; }
      if (!oldest || n.age > oldest.age) oldest = n;
    }
    slot ??= oldest!;
    if (slot.active && slot.id >= 0 && this.byId.get(slot.id) === slot) this.byId.delete(slot.id);
    Object.assign(slot, { id, x, y, z, dmg, shown: -1, age: 0, agg: 0, overkill, active: true, shield, jx: (Math.random() - 0.5) * 18 });
    slot.el.classList.toggle('ok', overkill);
    slot.el.classList.toggle('sh', shield);
    this.byId.set(id, slot);
  }

  /** Mark the latest number for an enemy as overkill (death arrives after its hit). */
  markOverkill(id: number): void {
    const n = this.byId.get(id);
    if (n && n.active) { n.overkill = true; n.el.classList.add('ok'); }
  }

  private placed: number[] = [];

  update(dt: number): void {
    this.placed.length = 0;
    for (const n of this.pool) {
      if (!n.active) continue;
      n.age += dt;
      n.agg += dt;
      if (n.age >= LIFE + (n.overkill ? 0.25 : 0)) {
        n.active = false;
        n.el.style.opacity = '0';
        if (this.byId.get(n.id) === n) this.byId.delete(n.id);
        continue;
      }
      const shownVal = Math.round(n.dmg);
      if (shownVal !== n.shown) { n.shown = shownVal; n.el.textContent = String(Math.max(1, shownVal)); }
      const k = Math.min(1, n.age / LIFE);
      const rise = 2 * (1 - (1 - k) * (1 - k));
      if (!this.project(n.x, n.y + rise, n.z, this.pt)) { n.el.style.opacity = '0'; continue; }
      const base = 0.7 + Math.log10(Math.max(1, n.dmg)) * 0.32;
      const pop = n.age < 0.08 ? 1 + (1 - n.age / 0.08) * 0.5 : 1;
      const s = base * pop * (n.overkill ? 1.6 : 1);
      // declutter: nudge up past numbers already placed this frame
      const px = this.pt.x + n.jx;
      let py = this.pt.y;
      const h = 15 * s;
      for (let guard = 0; guard < 6; guard++) {
        let hit = false;
        for (let i = 0; i < this.placed.length; i += 3) {
          if (Math.abs(this.placed[i]! - px) < 30 && Math.abs(this.placed[i + 1]! - py) < (this.placed[i + 2]! + h) * 0.5) { py = this.placed[i + 1]! - (this.placed[i + 2]! + h) * 0.5 - 1; hit = true; }
        }
        if (!hit) break;
      }
      this.placed.push(px, py, h);
      n.el.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(3)})`;
      n.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : 1);
    }
  }

  clear(): void {
    for (const n of this.pool) { n.active = false; n.el.style.opacity = '0'; }
    this.byId.clear();
  }
}

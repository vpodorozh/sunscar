// Pool of 8 point lights (no shadows). Always present in the scene so shader light counts never change.
import * as THREE from 'three';

interface Slot { light: THREE.PointLight; life: number; max: number; peak: number }

export class LightPool {
  private slots: Slot[] = [];
  private next = 0;
  /** global intensity scale (quality / fx) */
  scale = 1;

  constructor(scene: THREE.Scene, n = 8) {
    for (let i = 0; i < n; i++) {
      const light = new THREE.PointLight(0xffc46b, 0, 30, 2);
      light.castShadow = false;
      scene.add(light);
      this.slots.push({ light, life: 0, max: 1, peak: 0 });
    }
  }

  /** Flash: intensity decays to 0 over `life` seconds. Reuses the weakest/oldest slot. */
  flash(x: number, y: number, z: number, color: number, intensity: number, life: number, distance = 30): void {
    let best = this.slots[this.next]!;
    let bestScore = Infinity;
    for (const s of this.slots) {
      const score = s.life <= 0 ? -1 : s.peak * (s.life / s.max);
      if (score < bestScore) { bestScore = score; best = s; }
    }
    if (bestScore > intensity * this.scale) return; // all slots busy with brighter flashes
    this.next = (this.next + 1) % this.slots.length;
    best.light.position.set(x, y, z);
    best.light.color.setHex(color);
    best.light.distance = distance;
    best.life = life;
    best.max = life;
    best.peak = intensity * this.scale;
    best.light.intensity = best.peak;
  }

  update(dt: number): void {
    for (const s of this.slots) {
      if (s.life <= 0) { s.light.intensity = 0; continue; }
      s.life -= dt;
      const k = Math.max(0, s.life / s.max);
      s.light.intensity = s.peak * k * k;
    }
  }

  clear(): void {
    for (const s of this.slots) { s.life = 0; s.light.intensity = 0; }
  }
}

// Next-wave composition (HUD icons + counts) and in-world lane-entrance holograms.
import { ENEMIES } from '../sim/data/enemies';
import { LANE_POINTS } from '../sim/data/map';
import { FINAL_WAVE } from '../sim/constants';
import { getWaveDef, isBossWave } from '../sim/waves';
import type { EnemyType, GameState, LaneId } from '../sim/types';
import { el } from './dom';
import { ENEMY_ICON, GLYPH } from './icons';

const ORDER: EnemyType[] = ['leviathan', 'walker', 'gunship', 'crawler', 'shieldbearer', 'flitwing', 'raider', 'scuttler'];

/** Shape cues, not colour only: flyers get a chevron, bosses a frame (styles.css). */
const shapeClass = (t: EnemyType): string => `${ENEMIES[t].boss ? 'boss' : ''} ${ENEMIES[t].flying ? 'air' : ''}`.trim();

interface Holo { lane: LaneId; node: HTMLElement; x: number; z: number; key: string }

export class WavePreview {
  readonly root: HTMLElement;
  readonly holoLayer: HTMLElement;
  private list: HTMLElement;
  private key = '';
  private holos: Holo[] = [];
  private pt = { x: 0, y: 0 };

  constructor(private readonly project: (x: number, y: number, z: number, out: { x: number; y: number }) => boolean) {
    this.root = el('div', { class: 'wprev' });
    this.root.append(el('span', { class: 'micro' }, 'NEXT'));
    this.list = el('div', { class: 'wlist' });
    this.root.append(this.list);
    this.holoLayer = el('div', { class: 'holo-layer' });
    const entr: Record<LaneId, { x: number; z: number }> = {
      A: { x: LANE_POINTS.A[0]!.x + 4, z: LANE_POINTS.A[0]!.z },
      B: { x: LANE_POINTS.B[0]!.x + 4, z: LANE_POINTS.B[0]!.z },
      N: { x: LANE_POINTS.N[0]!.x + 8, z: LANE_POINTS.N[0]!.z },
      S: { x: LANE_POINTS.S[0]!.x + 8, z: LANE_POINTS.S[0]!.z },
    };
    for (const lane of ['A', 'B', 'N', 'S'] as LaneId[]) {
      const node = el('div', { class: `holo ${lane === 'N' || lane === 'S' ? 'air' : ''} hidden` });
      this.holoLayer.append(node);
      this.holos.push({ lane, node, x: entr[lane].x, z: entr[lane].z, key: '' });
    }
  }

  /** Wave number whose composition should be previewed (the next one to start). */
  private nextWave(s: GameState): number | null {
    if (s.phase === 'menu' || s.phase === 'won' || s.phase === 'lost') return s.phase === 'menu' ? 1 : null;
    if (!s.endless && s.wave >= FINAL_WAVE) return null;
    return s.wave + 1;
  }

  update(s: GameState): void {
    const w = this.nextWave(s);
    const show = w !== null && (s.countdown > 0 || s.phase === 'menu');
    const key = show ? `${w}:${s.config.opening ?? ''}` : '';
    if (key !== this.key) {
      this.key = key;
      this.root.classList.toggle('hidden', !show);
      const perLane: Record<LaneId, Map<EnemyType, number>> = { A: new Map(), B: new Map(), N: new Map(), S: new Map() };
      if (show && w !== null) {
        const def = getWaveDef(s.seed, w, s.config); // the first-run opening replaces wave 1
        const counts = new Map<EnemyType, number>();
        for (const g of def.groups) {
          counts.set(g.type, (counts.get(g.type) ?? 0) + g.count);
          for (let i = 0; i < g.count; i++) {
            const lane = g.lanes[i % g.lanes.length]!;
            perLane[lane].set(g.type, (perLane[lane].get(g.type) ?? 0) + 1);
          }
        }
        const boss = isBossWave(def);
        this.root.classList.toggle('boss', boss);
        this.list.innerHTML = (def.storm ? `<span class="wi storm" title="Sandstorm: ranges −15%">${GLYPH.storm}</span>` : '')
          + ORDER.filter((t) => counts.has(t)).map((t) =>
            `<span class="wi ${shapeClass(t)}" title="${t}" data-enemy="${t}" role="img" aria-label="${counts.get(t)} ${t}">${ENEMY_ICON[t]}<b class="num">${counts.get(t)}</b></span>`).join('');
      }
      for (const h of this.holos) {
        const m = perLane[h.lane];
        const any = show && m.size > 0;
        h.node.classList.toggle('hidden', !any);
        if (any) {
          const types = ORDER.filter((t) => m.has(t)).slice(0, 3);
          h.node.innerHTML = `<span class="hl">${h.lane === 'N' || h.lane === 'S' ? 'AIR' : 'LANE'} ${h.lane}</span><span class="hi">${types.map((t) => `<span class="${shapeClass(t)}">${ENEMY_ICON[t]}<b class="num">${m.get(t)}</b></span>`).join('')}</span>`;
        }
      }
    }
    if (show) {
      for (const h of this.holos) {
        if (h.node.classList.contains('hidden')) continue;
        const y = h.lane === 'N' || h.lane === 'S' ? 9 : 6;
        if (this.project(h.x, y, h.z, this.pt)) {
          h.node.style.transform = `translate3d(${Math.round(this.pt.x)}px, ${Math.round(this.pt.y)}px, 0) translate(-50%, -100%)`;
        }
      }
    }
  }
}

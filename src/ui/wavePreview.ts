// Next-wave composition (HUD icons + counts) and in-world lane-entrance holograms.
import { t, td } from './i18n';
import { ALL_ENEMY_TYPES, ENEMIES } from '../sim/data/enemies';
import { isFloodWave } from '../sim/mechanics/flood';
import { mapOf, type CompiledMap } from '../sim/map';
import { finalWaveOf } from '../sim/score';
import { isBossWave, scaledCount, waveDefFor } from '../sim/waves';
import type { EnemyType, GameState, LaneId } from '../sim/types';
import { el } from './dom';
import { ENEMY_ICON, GLYPH } from './icons';

const PHASE1_ORDER: EnemyType[] = ['leviathan', 'walker', 'gunship', 'crawler', 'shieldbearer', 'flitwing', 'raider', 'scuttler'];
/** Preview order: bosses first, then the phase-1 order, then phase-3 enemies in registry order (P3-0). */
const ORDER: EnemyType[] = [
  ...ALL_ENEMY_TYPES.filter((t) => ENEMIES[t].boss && !PHASE1_ORDER.includes(t)),
  ...PHASE1_ORDER,
  ...ALL_ENEMY_TYPES.filter((t) => !ENEMIES[t].boss && !PHASE1_ORDER.includes(t)),
];

/** Shape cues, not colour only: flyers get a chevron, bosses a frame (styles.css). */
const shapeClass = (t: EnemyType): string => `${ENEMIES[t].boss ? 'boss' : ''} ${ENEMIES[t].flying ? 'air' : ''}`.trim();

interface Holo { lane: LaneId; node: HTMLElement; x: number; z: number; key: string }

/** Move a tag anchored bottom-centre at `pt` (sized like `box`) below any panel it would overlap. */
export function clearPanels(pt: { x: number; y: number }, box: { width: number; height: number }, panels: readonly { left: number; top: number; right: number; bottom: number }[]): void {
  for (const p of panels) {
    const left = pt.x - box.width / 2;
    if (left < p.right && left + box.width > p.left && pt.y - box.height < p.bottom && pt.y > p.top) pt.y = p.bottom + box.height + 4;
  }
}

export class WavePreview {
  readonly root: HTMLElement;
  readonly holoLayer: HTMLElement;
  private list: HTMLElement;
  private key = '';
  private holos: Holo[] = [];
  private pt = { x: 0, y: 0 };

  constructor(private readonly project: (x: number, y: number, z: number, out: { x: number; y: number }) => boolean) {
    this.root = el('div', { class: 'wprev' });
    this.root.append(el('span', { class: 'micro' }, t('hud.next')));
    this.list = el('div', { class: 'wlist' });
    this.root.append(this.list);
    this.holoLayer = el('div', { class: 'holo-layer' });
    for (const lane of ['A', 'B', 'N', 'S'] as LaneId[]) {
      const node = el('div', { class: `holo ${lane === 'N' || lane === 'S' ? 'air' : ''} hidden` });
      this.holoLayer.append(node);
      this.holos.push({ lane, node, x: 0, z: 0, key: '' });
    }
  }

  private mapId = '';

  /** Hologram anchors: just inside each lane's entrance (ground +4, air +8 along x), per map. */
  private placeHolos(map: CompiledMap): void {
    this.mapId = map.key;
    for (const h of this.holos) {
      const p = map.lanes[h.lane]?.[0];
      h.x = p ? p.x + (map.airLanes.includes(h.lane) ? 8 : 4) : 0;
      h.z = p ? p.z : 0;
      h.key = '';
    }
  }

  /** Wave number whose composition should be previewed (the next one to start). */
  private nextWave(s: GameState): number | null {
    if (s.phase === 'menu' || s.phase === 'won' || s.phase === 'lost') return s.phase === 'menu' ? 1 : null;
    if (!s.endless && s.wave >= finalWaveOf(s)) return null;
    return s.wave + 1;
  }

  update(s: GameState): void {
    const map = mapOf(s);
    if (map.key !== this.mapId) { this.placeHolos(map); this.key = ''; }
    const w = this.nextWave(s);
    const show = w !== null && (s.countdown > 0 || s.phase === 'menu');
    const key = show ? `${w}:${s.seed}:${s.config.opening ?? ''}:${(s.config.mutators ?? []).join(',')}:${s.mods.enemyCountMult}` : '';
    if (key !== this.key) {
      this.key = key;
      this.root.classList.toggle('hidden', !show);
      const perLane: Record<LaneId, Map<EnemyType, number>> = { A: new Map(), B: new Map(), N: new Map(), S: new Map() };
      if (show && w !== null) {
        const def = waveDefFor(s, w); // the first-run opening replaces wave 1; mutators transform it
        const counts = new Map<EnemyType, number>();
        for (const g of def.groups) {
          const n = scaledCount(s, g.count); // mods: enemyCountMult
          counts.set(g.type, (counts.get(g.type) ?? 0) + n);
          for (let i = 0; i < n; i++) {
            const lane = g.lanes[i % g.lanes.length]!;
            perLane[lane].set(g.type, (perLane[lane].get(g.type) ?? 0) + 1);
          }
        }
        const boss = isBossWave(def);
        this.root.classList.toggle('boss', boss);
        const mech = map.mechanic; // MAPS2: FLOOD tag on flood waves
        const flood = mech?.kind === 'flood' && isFloodWave(s, mech, w) ? `<span class="wi floodtag" data-testid="flood-tag">${t('mech.flood.tag')}</span>` : '';
        this.list.innerHTML = flood + (def.storm || s.mods.stormAlways ? `<span class="wi storm" title="${t('wave.sandstormTitle')}">${GLYPH.storm}</span>` : '')
          + ORDER.filter((t) => counts.has(t)).map((type) => {
            const name = td(`enemy.${type}`, ENEMIES[type].name);
            return `<span class="wi ${shapeClass(type)}" title="${name}" data-enemy="${type}" role="img" aria-label="${counts.get(type)} ${name}">${ENEMY_ICON[type]}<b class="num">${counts.get(type)}</b></span>`;
          }).join('');
      }
      for (const h of this.holos) {
        const m = perLane[h.lane];
        const any = show && m.size > 0;
        h.node.classList.toggle('hidden', !any);
        if (any) {
          const types = ORDER.filter((t) => m.has(t)).slice(0, 3);
          h.node.innerHTML = `<span class="hl">${t(h.lane === 'N' || h.lane === 'S' ? 'wave.air' : 'wave.lane', { lane: h.lane })}</span><span class="hi">${types.map((type) => `<span class="${shapeClass(type)}">${ENEMY_ICON[type]}<b class="num">${m.get(type)}</b></span>`).join('')}</span>`;
        }
      }
    }
    if (show) {
      // review S8: a lane tag never sits under the top HUD panels
      const panels = Array.from(document.querySelectorAll('#hud > .tl, #hud > .tc, #hud > .tr'), (n) => n.getBoundingClientRect());
      for (const h of this.holos) {
        if (h.node.classList.contains('hidden')) continue;
        const y = h.lane === 'N' || h.lane === 'S' ? 9 : 6;
        if (this.project(h.x, y, h.z, this.pt)) {
          clearPanels(this.pt, h.node.getBoundingClientRect(), panels);
          h.node.style.transform = `translate3d(${Math.round(this.pt.x)}px, ${Math.round(this.pt.y)}px, 0) translate(-50%, -100%)`;
        }
      }
    }
  }
}

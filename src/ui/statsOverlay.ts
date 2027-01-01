// `?stats` panel: local counters and the last bus events. Read-only and click-through.
import type { AppEvent } from '../app/bus';
import type { Counters } from '../app/telemetry';
import './css/stats.css';

const S = { title: 'STATS', events: 'EVENTS' } as const;
const EVENTS_SHOWN = 20;

function line(e: AppEvent): string {
  switch (e.e) {
    case 'wave_clear': return `${e.e} ${e.wave}`;
    case 'run_end': return `${e.e} ${e.won ? 'won' : 'lost'}`;
    case 'run_start': return e.resumed ? `${e.e} resumed` : e.e;
    case 'screen': return `${e.e} ${e.id}`;
    case 'setting_changed': return `${e.e} ${e.key}`;
    default: return e.e;
  }
}

export function createStatsOverlay(
  parent: HTMLElement,
  counters: () => Readonly<Counters>,
  recent: () => readonly AppEvent[],
): { render: () => void } {
  const root = document.createElement('pre');
  root.className = 'stats-overlay';
  root.dataset.testid = 'stats-overlay';
  parent.appendChild(root);
  const render = () => {
    const rows = Object.entries(counters()).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(' ') : v ?? '-'}`);
    const events = recent().slice(-EVENTS_SHOWN).map(line);
    root.textContent = [S.title, ...rows, '', S.events, ...events].join('\n');
  };
  render();
  return { render };
}

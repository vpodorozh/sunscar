// ST-B pad actions (STEAM.md §3.2): the shared-action table, LB / RB card cycling with locks, the A context action
// and B cancel order (no pause fallback). Runs against a real Game (no renderer).
import { describe, expect, it } from 'vitest';
import { cardOrder, cycleCard, padCancel, padConfirm, PAD_SHARED_ACTIONS } from '../../src/app/pad/actions';
import { Game } from '../../src/app/game';
import { parseParams } from '../../src/app/params';
import { barTurrets } from '../../src/app/buildBar';
import type { TurretType } from '../../src/sim/types';

const newGame = () => {
  const g = new Game(parseParams('?seed=1&money=5000'));
  g.start();
  return g;
};

describe('PAD_SHARED_ACTIONS', () => {
  it('maps the STEAM.md §3.2 buttons to keyboard actions', () => {
    expect(PAD_SHARED_ACTIONS).toEqual({ x: 'orbital', y: 'overcharge', view: 'next', menu: 'pause', l3: 'home', r3: 'speed' });
  });
});

describe('cycleCard', () => {
  it('cycles the bar order, wrapping, and skips Arsenal-locked cards', () => {
    const g = newGame();
    const order = barTurrets(g.params);
    expect(cycleCard(g, 1, null)).toBe(order[0]);
    expect(cycleCard(g, 1, null)).toBe(order[1]);
    expect(cycleCard(g, -1, null)).toBe(order[0]);
    expect(cycleCard(g, -1, null)).toBe(order[order.length - 1]);
    g.ui.armed = null;
    g.ui.lockedTurrets = new Set<TurretType>([order[1]!]);
    expect(cardOrder(g)).not.toContain(order[1]);
    cycleCard(g, 1, order[0]!);
    expect(g.ui.armed).toBe(order[2]);
  });
  it('leaves Orbital targeting', () => {
    const g = newGame();
    g.ui.targeting = 'orbital';
    cycleCard(g, 1, null);
    expect(g.ui.targeting).toBeNull();
  });
});

describe('padConfirm', () => {
  it('empty pad: arm the last card, then place it (disarms)', () => {
    const g = newGame();
    const order = cardOrder(g);
    g.ui.hoverPad = 0;
    expect(padConfirm(g, null, order[1]!)).toBe('armed');
    expect(g.ui.armed).toBe(order[1]);
    expect(padConfirm(g, null, order[1]!)).toBe('placed');
    expect(g.state.pads[0]!.turretId).not.toBeNull();
    expect(g.ui.armed).toBeNull();
  });
  it('turret pad: selects it (panel opens)', () => {
    const g = newGame();
    g.placeTurret(2, cardOrder(g)[0]!);
    g.ui.hoverPad = 2;
    expect(padConfirm(g, null, null)).toBe('selected');
    expect(g.ui.selectedPad).toBe(2);
  });
  it('not enough Solite: denied, the card stays armed', () => {
    const g = new Game(parseParams('?seed=1&money=0'));
    g.start();
    g.ui.hoverPad = 0;
    g.ui.armed = cardOrder(g)[0]!;
    expect(padConfirm(g, null, null)).toBe('denied');
    expect(g.ui.armed).not.toBeNull();
  });
  it('Orbital targeting: casts at the ground point and leaves targeting', () => {
    const g = newGame();
    g.state.abilities.orbital.cd = 0;
    g.ui.targeting = 'orbital';
    expect(padConfirm(g, null, null)).toBe('none');
    expect(padConfirm(g, { x: 0, z: 0 }, null)).toBe('orbital');
    expect(g.ui.targeting).toBeNull();
  });
  it('no pad under the cursor: nothing', () => {
    const g = newGame();
    expect(padConfirm(g, { x: 0, z: 0 }, null)).toBe('none');
  });
});

describe('padCancel', () => {
  it('targeting → armed → selection, never pauses', () => {
    const g = newGame();
    g.ui.targeting = 'orbital'; g.ui.armed = 'pulse' as TurretType; g.ui.selectedPad = 1;
    expect(padCancel(g.ui)).toBe(true); expect(g.ui.targeting).toBeNull(); expect(g.ui.armed).not.toBeNull();
    expect(padCancel(g.ui)).toBe(true); expect(g.ui.armed).toBeNull(); expect(g.ui.selectedPad).toBe(1);
    expect(padCancel(g.ui)).toBe(true); expect(g.ui.selectedPad).toBeNull();
    expect(padCancel(g.ui)).toBe(false);
    expect(g.loop.paused).toBe(false);
  });
});

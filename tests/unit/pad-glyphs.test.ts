// ST-B glyphs (STEAM.md §3.3, D9): keyboard keys in kbm / touch, pad SVGs in pad mode, PlayStation shapes by family,
// actions without a pad binding render as hidden, pinned glyphs ignore the mode.
import { afterEach, describe, expect, it } from 'vitest';
import { glyphDef, glyphHtml, padSvg, setGlyphFamily, setGlyphMode } from '../../src/ui/glyphs';
import { PAD_SHARED_ACTIONS } from '../../src/app/pad/actions';

afterEach(() => { setGlyphMode('kbm'); setGlyphFamily('xbox'); });

describe('glyphs', () => {
  it('kbm shows the key, pad shows the button', () => {
    expect(glyphHtml('next')).toContain('>SPACE</kbd>');
    setGlyphMode('pad');
    const h = glyphHtml('next');
    expect(h).toContain('pg-view');
    expect(h).not.toContain('SPACE');
  });
  it('touch renders like kbm (CSS hides key hints on touch)', () => {
    setGlyphMode('touch');
    expect(glyphHtml('pause')).toContain('>P</kbd>');
  });
  it('actions without a pad control are hidden in pad mode (SELL has no shortcut)', () => {
    setGlyphMode('pad');
    expect(glyphHtml('sell')).toContain('glyph-none');
    expect(glyphHtml('build3')).toContain('glyph-none');
    expect(glyphHtml('upgrade')).not.toContain('glyph-none');
  });
  it('pinned glyphs keep their mode', () => {
    expect(glyphHtml('fire', { pin: 'pad' })).toContain('pg-rt');
    expect(glyphHtml('fire', { pin: 'pad' })).toContain('data-glyph-mode="pad"');
  });
  it('PlayStation family draws shapes and L1 / R2 labels', () => {
    expect(padSvg('a', 'xbox')).toContain('>A<');
    expect(padSvg('a', 'playstation')).not.toContain('>A<');
    expect(padSvg('lb', 'playstation')).toContain('L1');
    expect(padSvg('rt', 'playstation')).toContain('R2');
  });
  it('every shared pad action has a pad glyph matching its button', () => {
    const map: Record<string, string> = { orbital: 'x', overcharge: 'y', next: 'view', pause: 'menu', home: 'l3', speed: 'r3' };
    for (const [btn, action] of Object.entries(PAD_SHARED_ACTIONS)) {
      expect(glyphDef(action as Parameters<typeof glyphDef>[0]).pad).toEqual([btn]);
      expect(map[action!]).toBe(btn);
    }
  });
});

// ST-A error page (docs/tech/STEAM.md §4 "Errors"): localized, escaped, QUIT reachable.
import { describe, expect, it } from 'vitest';
import { errorKind, errorPageHtml, pickCatalog } from '../../desktop/errorPage';
import { en } from '../../src/ui/locales/en';
import { de } from '../../src/ui/locales/de';

describe('error page', () => {
  it('picks the catalogue by language, English otherwise', () => {
    expect(pickCatalog('de-AT').lang).toBe('de');
    expect(pickCatalog('pt_BR').lang).toBe('pt');
    expect(pickCatalog('zz').lang).toBe('en');
    expect(pickCatalog(undefined).lang).toBe('en');
  });

  it('names the GPU requirement for webgl and offers QUIT', () => {
    const html = errorPageHtml('webgl', 'en-US');
    expect(html).toContain(en['desk.err.webglTitle']);
    expect(html).toContain('WebGL 2');
    expect(html).toContain('data-testid="desk-error-quit"');
    expect(html).toContain('sunscarDesktop.app.quit');
  });

  it('crash page in German', () => {
    const html = errorPageHtml('crash', 'de');
    expect(html).toContain('lang="de"');
    expect(html).toContain(de['desk.err.crashTitle']);
  });

  it('unknown kinds fall back to webgl', () => {
    expect(errorKind('crash')).toBe('crash');
    expect(errorKind('<script>')).toBe('webgl');
    expect(errorKind(null)).toBe('webgl');
  });
});

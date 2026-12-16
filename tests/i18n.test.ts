import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  LOCALES,
  UI_DICT,
  formatCatalogNo,
  localizePath,
  resolveLocalizedText,
  stripLocalePrefix,
} from '../src/lib/i18n';

describe('5-language i18n routing, catalog numbering, and fallback resolution', () => {
  it('maintains 100% key parity across zh, en, de, fr, and ja UI dictionaries', () => {
    expect(LOCALES).toEqual(['zh', 'en', 'de', 'fr', 'ja']);
    expect(DEFAULT_LOCALE).toBe('zh');

    const baseKeys = Object.keys(UI_DICT.zh).sort();
    expect(baseKeys.length).toBeGreaterThan(40);

    for (const locale of LOCALES) {
      expect(Object.keys(UI_DICT[locale]).sort()).toEqual(baseKeys);
      expect(UI_DICT[locale].colAccess).not.toBe(UI_DICT[locale].colActions);
      for (const key of baseKeys) {
        const value = UI_DICT[locale][key as keyof typeof UI_DICT.zh];
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it.each(LOCALES)('provides a sky selector and five distinct mode names in %s', (locale) => {
    const t = UI_DICT[locale];
    expect(t.skyLabel.trim()).toBeTruthy();
    const modes = [t.skyAuto, t.skyDawn, t.skyDaylight, t.skyTwilight, t.skyMidnight];
    expect(new Set(modes.map((mode) => mode.trim())).size).toBe(5);
  });

  it('keeps Chinese on root path and prefixes en/de/fr/ja while preserving slugs and query strings', () => {
    expect(localizePath('/', 'zh')).toBe('/');
    expect(localizePath('/item/kant-atlas/', 'zh')).toBe('/item/kant-atlas/');
    expect(localizePath('/item/kant-atlas/', 'de')).toBe('/de/item/kant-atlas/');
    expect(localizePath('/topic/schelling/', 'ja')).toBe('/ja/topic/schelling/');
    expect(localizePath('/?q=AA&view=cards', 'fr')).toBe('/fr/?q=AA&view=cards');

    expect(stripLocalePrefix('/de/item/mdz-bsb/')).toEqual({
      locale: 'de',
      basePath: '/item/mdz-bsb/',
    });
    expect(stripLocalePrefix('/item/mdz-bsb/')).toEqual({
      locale: 'zh',
      basePath: '/item/mdz-bsb/',
    });
    expect(stripLocalePrefix('/en/')).toEqual({
      locale: 'en',
      basePath: '/',
    });
  });

  it('formats permanent catalog numbers cleanly and uses --- when unassigned', () => {
    expect(formatCatalogNo(1)).toBe('001');
    expect(formatCatalogNo(17)).toBe('017');
    expect(formatCatalogNo(54)).toBe('054');
    expect(formatCatalogNo(100)).toBe('100');
    expect(formatCatalogNo(1000)).toBe('1000');
    expect(formatCatalogNo(undefined)).toBe('---');
  });

  it('resolves localized text deterministically: active -> en -> zh -> first available', () => {
    expect(resolveLocalizedText({ zh: '中文', en: 'English' }, 'zh')).toEqual({
      text: '中文',
      resolvedLocale: 'zh',
      isFallback: false,
    });

    expect(resolveLocalizedText({ zh: '中文', en: 'English' }, 'de')).toEqual({
      text: 'English',
      resolvedLocale: 'en',
      isFallback: true,
    });

    expect(resolveLocalizedText({ zh: '中文' }, 'fr')).toEqual({
      text: '中文',
      resolvedLocale: 'zh',
      isFallback: true,
    });

    expect(resolveLocalizedText({ ja: '日本語のみ' }, 'fr')).toEqual({
      text: '日本語のみ',
      resolvedLocale: 'ja',
      isFallback: true,
    });
  });
});

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTER_STATE,
  classifyEmptyState,
  computeFacetCounts,
  evaluateCatalog,
  filterCatalogEntries,
  normalizeForSearch,
  parseFilterStateFromSearch,
  serializeFilterStateToSearch,
  type SearchableEntry,
} from '../src/lib/filter-engine';

const fixtures: SearchableEntry[] = [
  {
    id: 'kant-atlas',
    catalogNo: 2,
    title: 'Kant Atlas',
    titleLang: 'en',
    localizedTitle: { zh: '康德学院版电子全集', ja: 'カント全集デジタル版' },
    abbreviations: ['AA', 'R'],
    aliases: ['康德', 'Immanuel Kant', 'Akademie-Ausgabe', 'AA 4:421'],
    summary: { zh: '康德学院版全集电子版，支持按卷页和反思编号检索。', en: 'Digital Kant Akademie-Ausgabe with pagination and Reflexionen search.' },
    notes: { zh: '支持直接查 AA 4:421 或 R 5552。' },
    domains: ['kantatlas.com'],
    access: 'open',
    kind: ['digital-edition'],
    capabilities: ['full-text', 'citation-locator'],
    languages: ['de'],
    subjects: ['philosophy', 'german-idealism', 'kant'],
    tagText: '原典数字版 digital editions 康德 kant 德语 german',
  },
  {
    id: 'soren-kierkegaards-skrifter',
    catalogNo: 17,
    title: 'Søren Kierkegaards Skrifter',
    titleLang: 'da',
    localizedTitle: { zh: '克尔凯郭尔全集（SKS）' },
    abbreviations: ['SKS'],
    aliases: ['Kierkegaard', '克尔凯郭尔', '齐克果'],
    summary: { zh: '克尔凯郭尔著作、日记、笔记与书信批判版。', en: 'Critical edition of Kierkegaard works, journals, and letters.' },
    notes: { zh: '现托管于丹麦皇家图书馆。' },
    domains: ['tekster.kb.dk', 'teol.ku.dk'],
    access: 'open',
    kind: ['digital-edition'],
    capabilities: ['full-text', 'variant-compare'],
    languages: ['da'],
    subjects: ['philosophy', 'kierkegaard'],
    tagText: '原典数字版 克尔凯郭尔 kierkegaard 丹麦语 danish',
  },
  {
    id: 'persee',
    catalogNo: 48,
    title: 'Persée',
    titleLang: 'fr',
    localizedTitle: { zh: 'Persée 法语人文期刊库' },
    abbreviations: [],
    aliases: ['Persee', '法文期刊'],
    summary: { zh: '法语人文社科过刊开放获取平台，含 Böhlau 等对照引文。', en: 'French humanities back-issue journal portal.' },
    notes: {},
    domains: ['persee.fr'],
    access: 'partial-oa',
    kind: ['digital-archive', 'encyclopedia-papers'],
    capabilities: ['full-text', 'download'],
    languages: ['fr'],
    subjects: ['humanities'],
    tagText: '数字馆藏 百科与论文 法语 french',
  },
  {
    id: 'community-sample',
    catalogNo: 99,
    title: 'Community Mirror Sample',
    titleLang: 'en',
    localizedTitle: {},
    abbreviations: ['AA'],
    aliases: ['社区镜像'],
    summary: { zh: '仅作隔离档位测试用的社区渠道样例。' },
    notes: {},
    domains: ['mirror.example.org'],
    access: 'community-channel',
    kind: ['digital-archive'],
    capabilities: ['download'],
    languages: ['de'],
    subjects: ['philosophy'],
    tagText: '社区渠道',
  },
];

describe('Search normalization, match-reason surfacing, and multi-facet filtering', () => {
  it('normalizes Nordic, German, and French diacritics/ligatures while preserving CJK', () => {
    expect(normalizeForSearch('Søren Kierkegaard')).toBe('soren kierkegaard');
    expect(normalizeForSearch('Persée · Böhlau · daß')).toBe('persee · bohlau · dass');
    expect(normalizeForSearch('Jacobi-Wörterbuch')).toBe('jacobi-worterbuch');
    expect(normalizeForSearch('谢林 世界时代')).toBe('谢林 世界时代');
  });

  it('matches Søren via ASCII "Soren" and surfaces hidden abbreviation match reason for "AA"', () => {
    const soren = filterCatalogEntries(fixtures, { ...DEFAULT_FILTER_STATE, query: 'Soren' }, 'zh');
    expect(soren.openResults.map((r) => r.entry.id)).toEqual(['soren-kierkegaards-skrifter']);

    const aa = filterCatalogEntries(fixtures, { ...DEFAULT_FILTER_STATE, query: 'AA' }, 'en');
    expect(aa.openResults.map((r) => r.entry.id)).toEqual(['kant-atlas']);
    expect(aa.openResults[0].matchReason).toEqual({
      type: 'abbreviation',
      value: 'AA',
    });
  });

  it('isolates community-channel by default even on exact abbreviation queries, and splits sections when opted in', () => {
    const defaultRun = filterCatalogEntries(fixtures, { ...DEFAULT_FILTER_STATE, query: 'AA' }, 'zh');
    expect(defaultRun.openResults.map((r) => r.entry.id)).toEqual(['kant-atlas']);
    expect(defaultRun.communityResults).toEqual([]);

    const optedIn = filterCatalogEntries(
      fixtures,
      { ...DEFAULT_FILTER_STATE, query: 'AA', includeCommunity: true },
      'zh',
    );
    expect(optedIn.openResults.map((r) => r.entry.id)).toEqual(['kant-atlas']);
    expect(optedIn.communityResults.map((r) => r.entry.id)).toEqual(['community-sample']);
  });

  it('applies OR within one facet dimension and AND across dimensions, with accurate cross-facet counts', () => {
    const state = {
      ...DEFAULT_FILTER_STATE,
      languages: ['de', 'da'],
      kind: ['digital-edition'],
    };
    const filtered = filterCatalogEntries(fixtures, state, 'zh');
    expect(filtered.openResults.map((r) => r.entry.id)).toEqual([
      'kant-atlas',
      'soren-kierkegaards-skrifter',
    ]);

    const counts = computeFacetCounts(fixtures, { ...DEFAULT_FILTER_STATE, languages: ['de'] }, 'zh');
    expect(counts.kind['digital-edition']).toBe(1);
    expect(counts.kind['digital-archive'] ?? 0).toBe(0);
    // Language counts ignore the active language selection so users can OR additional languages
    expect(counts.languages.da).toBe(1);
    expect(counts.languages.fr).toBe(1);
  });

  it('round-trips URL query params and distinguishes empty states cleanly', () => {
    const state = {
      ...DEFAULT_FILTER_STATE,
      query: '谢林',
      kind: ['digital-edition'],
      languages: ['de'],
      view: 'cards' as const,
      sort: 'alpha' as const,
    };
    expect(parseFilterStateFromSearch('').view).toBe('ledger');
    const serialized = serializeFilterStateToSearch(state);
    expect(parseFilterStateFromSearch(serialized)).toEqual(state);

    expect(classifyEmptyState(state, 0)).toBe('filters-too-narrow');
    expect(classifyEmptyState({ ...DEFAULT_FILTER_STATE, query: '不存在的库' }, 0)).toBe('no-match');
  });
});

describe('combined catalogue evaluation', () => {
  it('counts before facet selection and keeps the chart independent of all facets', () => {
    const state = { ...DEFAULT_FILTER_STATE, query: 'AA', languages: ['fr'] };
    const result = evaluateCatalog(fixtures, state, 'en');
    expect(result.openResults).toEqual([]);
    expect(result.matchedOpenIds.size).toBe(0);
    expect(result.communityResults).toEqual([]);
    expect(result.queryMatchedOpen).toEqual([fixtures[0]]);
    expect(result.facetCounts.languages).toEqual({ de: 1 });
    expect(result.facetCounts.kind).toEqual({});
    expect(result.facetCounts).toEqual(computeFacetCounts(fixtures, state, 'en'));
  });

  it('reuses prepared data across queries without caching locale-dependent reasons or scores', () => {
    const entry = { ...fixtures[0], aliases: ['Kritik'], localizedTitle: { de: 'Kritik der Vernunft' } };
    for (const [query, locale, score, reason] of [
      ['krit', 'en', 60, { type: 'alias', value: 'Kritik' }],
      ['krit', 'de', 80, null],
      ['AA Kritik', 'en', 230, { type: 'abbreviation', value: 'AA' }],
      ['AA Kritik', 'de', 230, null],
      ['AA pagination', 'en', 148, { type: 'abbreviation', value: 'AA' }],
    ] as const) {
      const state = { ...DEFAULT_FILTER_STATE, query };
      const cached = evaluateCatalog([entry], state, locale);
      expect(cached.openResults).toEqual([{ entry, score, matchReason: reason }]);
      expect(cached).toEqual(evaluateCatalog([structuredClone(entry)], state, locale));
      expect(cached.openResults).toEqual(filterCatalogEntries([entry], state, locale).openResults);
    }
  });
});

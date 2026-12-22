import type { Locale, LocalizedTextMap } from './i18n';
import type { AccessTier } from './schema';

export type ViewMode = 'ledger' | 'cards';
export type SortMode = 'catalogNo' | 'alpha' | 'relevance';

export interface SearchableEntry {
  id: string;
  catalogNo?: number;
  title: string;
  titleLang: string;
  localizedTitle: LocalizedTextMap;
  abbreviations: string[];
  aliases: string[];
  summary: LocalizedTextMap;
  notes: LocalizedTextMap;
  domains: string[];
  access: AccessTier;
  kind: string[];
  capabilities: string[];
  languages: string[];
  subjects: string[];
  tagText: string;
}

export interface FilterState {
  query: string;
  kind: string[];
  capabilities: string[];
  languages: string[];
  access: string[];
  subjects: string[];
  includeCommunity: boolean;
  sort: SortMode;
  view: ViewMode;
}

export const DEFAULT_FILTER_STATE: FilterState = {
  query: '',
  kind: [],
  capabilities: [],
  languages: [],
  access: [],
  subjects: [],
  includeCommunity: false,
  sort: 'catalogNo',
  view: 'ledger',
};

export interface MatchReason {
  type: 'abbreviation' | 'alias';
  value: string;
}

export interface ScoredEntry {
  entry: SearchableEntry;
  score: number;
  matchReason: MatchReason | null;
}

export interface FilterResult {
  openResults: ScoredEntry[];
  communityResults: ScoredEntry[];
  matchedOpenIds: Set<string>;
}

export interface FacetCounts {
  kind: Record<string, number>;
  capabilities: Record<string, number>;
  languages: Record<string, number>;
  access: Record<string, number>;
  subjects: Record<string, number>;
  communityCount: number;
}

const CHAR_FOLD_MAP: Record<string, string> = {
  ø: 'o',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
};

export function normalizeForSearch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[øßæœłđðþ]/g, (ch) => CHAR_FOLD_MAP[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const dimensions = ['kind', 'capabilities', 'languages', 'access', 'subjects'] as const;

function normalizeNames(names: string[]) {
  return names.map((raw) => ({ raw, norm: normalizeForSearch(raw) }));
}

function normalizeTexts(texts: LocalizedTextMap) {
  return Object.values(texts).map((value) => normalizeForSearch(value ?? ''));
}

function prepareEntry(entry: SearchableEntry) {
  const localizedTitle = Object.fromEntries(
    Object.entries(entry.localizedTitle).map(([key, title]) => [key, normalizeForSearch(title ?? '')]),
  );
  return {
    id: normalizeForSearch(entry.id),
    title: normalizeForSearch(entry.title),
    localizedTitle,
    allLocalizedTitles: Object.values(localizedTitle),
    abbreviations: normalizeNames(entry.abbreviations),
    aliases: normalizeNames(entry.aliases),
    summaries: normalizeTexts(entry.summary),
    notes: normalizeTexts(entry.notes),
    domains: entry.domains.map(normalizeForSearch),
    tagText: normalizeForSearch(entry.tagText),
    facets: {
      kind: new Set(entry.kind),
      capabilities: new Set(entry.capabilities),
      languages: new Set(entry.languages),
      access: new Set<string>([entry.access]),
      subjects: new Set(entry.subjects),
    },
  };
}

type PreparedEntry = ReturnType<typeof prepareEntry>;
// A loaded search index replaces the lightweight rows with new, immutable entry objects.
const prepared = new WeakMap<SearchableEntry, PreparedEntry>();

function getPrepared(entry: SearchableEntry) {
  let cached = prepared.get(entry);
  if (!cached) {
    cached = prepareEntry(entry);
    prepared.set(entry, cached);
  }
  return cached;
}

function prepareToken(value: string) {
  const boundary = /^[a-z0-9]{1,2}$/.test(value)
    ? new RegExp(`(?:^|[^a-z0-9])${value}(?:$|[^a-z0-9])`)
    : null;
  return {
    value,
    short: Boolean(boundary),
    matches: (text: string) => boundary ? boundary.test(text) : text.includes(value),
  };
}

type Token = ReturnType<typeof prepareToken>;

function matchIdentifiers(entry: PreparedEntry, { value, matches, short }: Token) {
  const exactAbbrev = entry.abbreviations.find((a) => a.norm === value);
  const exactAlias = entry.aliases.find((a) => a.norm === value);
  const abbreviation = exactAbbrev ?? (short ? undefined : entry.abbreviations.find((a) => a.norm.startsWith(value)));
  const alias = exactAlias ?? entry.aliases.find((a) => matches(a.norm));
  const score = Math.max(
    exactAbbrev ? 120 : abbreviation ? 70 : 0,
    exactAlias ? 110 : alias ? 55 : 0,
    entry.id === value ? 110 : 0,
  );
  return { score, abbreviation: abbreviation?.raw, alias: alias?.raw };
}

function matchHeading(entry: PreparedEntry, { value, matches, short }: Token, locale: Locale) {
  if (entry.title === value || entry.allLocalizedTitles.includes(value)) return 100;
  const local = entry.localizedTitle[locale] ?? '';
  if (matches(entry.title) || matches(local)) {
    return short || entry.title.startsWith(value) || local.startsWith(value) ? 80 : 65;
  }
  return entry.allLocalizedTitles.some(matches) ? 60 : 0;
}

function scoreTokenForEntry(entry: PreparedEntry, token: Token, locale: Locale) {
  const identifiers = matchIdentifiers(entry, token);
  const heading = matchHeading(entry, token, locale);
  let score = Math.max(identifiers.score, heading);
  if (!score) {
    if (token.matches(entry.tagText)) score = 40;
    else if (!token.short && entry.domains.some(token.matches)) score = 35;
    else if (entry.summaries.some(token.matches)) score = 28;
    else if (entry.notes.some(token.matches)) score = 18;
  }
  // A partial match in another locale (60) still needs a reason in this locale.
  return { score, direct: heading > 60, identifiers };
}

function scoreEntryForTokens(entry: PreparedEntry, tokens: Token[], locale: Locale) {
  let score = 0;
  let direct = false;
  let matchReason: MatchReason | null = null;
  for (const token of tokens) {
    const match = scoreTokenForEntry(entry, token, locale);
    if (!match.score) return null;
    score += match.score;
    direct ||= match.direct;
    const { abbreviation, alias } = match.identifiers;
    if (abbreviation && matchReason?.type !== 'abbreviation') {
      matchReason = { type: 'abbreviation', value: abbreviation };
    } else if (alias && !matchReason) {
      matchReason = { type: 'alias', value: alias };
    }
  }
  return { score, matchReason: direct ? null : matchReason };
}

function sortScoredEntries(items: ScoredEntry[], sort: SortMode, hasQuery: boolean): ScoredEntry[] {
  const effectiveSort: SortMode = sort === 'relevance' && !hasQuery ? 'catalogNo' : sort;
  return [...items].sort((a, b) => {
    if (effectiveSort === 'relevance' || (hasQuery && effectiveSort === 'catalogNo' && a.score !== b.score)) {
      if (b.score !== a.score) return b.score - a.score;
    }
    if (effectiveSort === 'alpha') {
      return a.entry.title.localeCompare(b.entry.title);
    }
    const aNo = a.entry.catalogNo ?? Number.MAX_SAFE_INTEGER;
    const bNo = b.entry.catalogNo ?? Number.MAX_SAFE_INTEGER;
    if (aNo !== bNo) return aNo - bNo;
    return a.entry.title.localeCompare(b.entry.title);
  });
}

export function evaluateCatalog(entries: SearchableEntry[], state: FilterState, locale: Locale) {
  const tokens = normalizeForSearch(state.query).split(' ').filter(Boolean).map(prepareToken);
  const open: ScoredEntry[] = [];
  const community: ScoredEntry[] = [];
  const queryMatchedOpen: SearchableEntry[] = [];
  const facetCounts: FacetCounts = {
    kind: {}, capabilities: {}, languages: {}, access: {}, subjects: {}, communityCount: 0,
  };
  const active = dimensions.filter((key) => state[key].length);
  for (const entry of entries) {
    const data = getPrepared(entry);
    const match = scoreEntryForTokens(data, tokens, locale);
    if (!match) continue;
    const missed = active.filter((key) => !state[key].some((id) => data.facets[key].has(id)));
    if (entry.access === 'community-channel') {
      if (missed.some((key) => key !== 'access')) continue;
      facetCounts.communityCount++;
      if (state.includeCommunity) community.push({ entry, ...match });
      continue;
    }

    queryMatchedOpen.push(entry);
    // An entry missing just one facet contributes only to that facet's alternatives.
    if (missed.length > 1) continue;
    if (!missed.length) open.push({ entry, ...match });
    for (const key of missed.length ? missed : dimensions) {
      const counts = facetCounts[key];
      for (const id of data.facets[key]) counts[id] = (counts[id] ?? 0) + 1;
    }
  }

  const openResults = sortScoredEntries(open, state.sort, tokens.length > 0);
  return {
    openResults,
    communityResults: sortScoredEntries(community, state.sort, tokens.length > 0),
    matchedOpenIds: new Set(openResults.map(({ entry }) => entry.id)),
    facetCounts,
    queryMatchedOpen,
  };
}

export function filterCatalogEntries(entries: SearchableEntry[], state: FilterState, locale: Locale): FilterResult {
  const { openResults, communityResults, matchedOpenIds } = evaluateCatalog(entries, state, locale);
  return { openResults, communityResults, matchedOpenIds };
}

export function computeFacetCounts(entries: SearchableEntry[], state: FilterState, locale: Locale): FacetCounts {
  return evaluateCatalog(entries, state, locale).facetCounts;
}

function parseListParam(params: URLSearchParams, key: string): string[] {
  const raw = params.get(key);
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
}

export function parseFilterStateFromSearch(search: string): FilterState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const viewRaw = params.get('view');
  const sortRaw = params.get('sort');

  return {
    query: (params.get('q') ?? '').trim(),
    kind: parseListParam(params, 'kind'),
    capabilities: parseListParam(params, 'cap'),
    languages: parseListParam(params, 'lang'),
    access: parseListParam(params, 'access'),
    subjects: parseListParam(params, 'subject'),
    includeCommunity: params.get('community') === '1',
    sort: sortRaw === 'alpha' || sortRaw === 'relevance' || sortRaw === 'catalogNo' ? sortRaw : 'catalogNo',
    view: viewRaw === 'cards' ? 'cards' : DEFAULT_FILTER_STATE.view,
  };
}

export function serializeFilterStateToSearch(state: FilterState): string {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.kind.length > 0) params.set('kind', state.kind.join(','));
  if (state.capabilities.length > 0) params.set('cap', state.capabilities.join(','));
  if (state.languages.length > 0) params.set('lang', state.languages.join(','));
  if (state.access.length > 0) params.set('access', state.access.join(','));
  if (state.subjects.length > 0) params.set('subject', state.subjects.join(','));
  if (state.includeCommunity) params.set('community', '1');
  if (state.sort !== 'catalogNo') params.set('sort', state.sort);
  if (state.view !== DEFAULT_FILTER_STATE.view) params.set('view', state.view);

  const str = params.toString();
  return str ? `?${str}` : '';
}

export function countActiveFacetSelections(state: FilterState): number {
  return (
    state.kind.length +
    state.capabilities.length +
    state.languages.length +
    state.access.length +
    state.subjects.length +
    (state.includeCommunity ? 1 : 0)
  );
}

export function classifyEmptyState(
  state: FilterState,
  totalMatchedCount: number,
): 'none' | 'filters-too-narrow' | 'no-match' {
  if (totalMatchedCount > 0) return 'none';
  if (countActiveFacetSelections(state) > 0) return 'filters-too-narrow';
  return 'no-match';
}

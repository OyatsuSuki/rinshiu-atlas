import type { Locale, LocalizedTextMap } from './i18n';
import type { AccessTier } from './schema';

export type ViewMode = 'ledger' | 'cards';
export type SortMode = 'catalogNo' | 'alpha' | 'relevance';
export type GroupAxis = 'kind' | 'subject' | 'language';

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
  group: GroupAxis;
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
  view: 'cards',
  group: 'kind',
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

export function findHighlightRange(
  raw: string,
  words: string[],
): { start: number; end: number } | null {
  if (!raw || words.length === 0) return null;

  let folded = '';
  const charStarts: number[] = [];
  const charEnds: number[] = [];
  let inSpace = false;

  for (let i = 0; i < raw.length; ) {
    const cp = raw.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const next = i + ch.length;

    if (/\s/.test(ch)) {
      if (folded.length > 0 && !inSpace) {
        folded += ' ';
        charStarts.push(i);
        charEnds.push(next);
        inSpace = true;
      }
    } else {
      inSpace = false;
      const piece = ch
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[øßæœłđðþ]/g, (c) => CHAR_FOLD_MAP[c] ?? c)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      for (const fch of piece) {
        folded += fch;
        charStarts.push(i);
        charEnds.push(next);
      }
    }
    i = next;
  }

  let bestStart = Infinity;
  let bestEnd = 0;

  for (const word of words) {
    if (!word) continue;
    let idx = -1;
    if (/^[a-z0-9]{1,2}$/.test(word)) {
      const re = new RegExp(`(^|[^a-z0-9])(${escapeRegExp(word)})(?=$|[^a-z0-9])`);
      const m = re.exec(folded);
      if (m) idx = m.index + m[1].length;
    } else {
      idx = folded.indexOf(word);
    }

    if (idx >= 0 && idx < bestStart) {
      bestStart = idx;
      bestEnd = idx + word.length;
    }
  }

  if (bestEnd === 0 || bestStart >= charStarts.length || bestEnd - 1 >= charEnds.length) {
    return null;
  }

  return {
    start: charStarts[bestStart],
    end: charEnds[bestEnd - 1],
  };
}

function tokenizeQuery(query: string): string[] {
  const normalized = normalizeForSearch(query);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

function matchesMultiFacet(
  entry: SearchableEntry,
  state: FilterState,
  omitDimension?: 'kind' | 'capabilities' | 'languages' | 'access' | 'subjects',
): boolean {
  if (omitDimension !== 'kind' && state.kind.length > 0) {
    if (!state.kind.some((k) => entry.kind.includes(k))) return false;
  }
  if (omitDimension !== 'capabilities' && state.capabilities.length > 0) {
    if (!state.capabilities.some((c) => entry.capabilities.includes(c))) return false;
  }
  if (omitDimension !== 'languages' && state.languages.length > 0) {
    if (!state.languages.some((l) => entry.languages.includes(l))) return false;
  }
  if (omitDimension !== 'access' && state.access.length > 0) {
    if (!state.access.includes(entry.access)) return false;
  }
  if (omitDimension !== 'subjects' && state.subjects.length > 0) {
    if (!state.subjects.some((s) => entry.subjects.includes(s))) return false;
  }
  return true;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textMatchesToken(normalizedText: string, token: string, isShortLatin: boolean): boolean {
  if (!normalizedText) return false;
  if (!isShortLatin) return normalizedText.includes(token);
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?:$|[^a-z0-9])`).test(normalizedText);
}

function scoreEntryForTokens(
  entry: SearchableEntry,
  tokens: string[],
  locale: Locale,
): { score: number; matchReason: MatchReason | null } | null {
  if (tokens.length === 0) {
    return { score: 0, matchReason: null };
  }

  const normId = normalizeForSearch(entry.id);
  const normTitle = normalizeForSearch(entry.title);
  const visibleLocalTitle = entry.localizedTitle[locale]
    ? normalizeForSearch(entry.localizedTitle[locale]!)
    : '';
  const allLocalizedTitles = Object.values(entry.localizedTitle)
    .filter(Boolean)
    .map((v) => normalizeForSearch(v!));
  const normAbbrevs = entry.abbreviations.map((raw) => ({ raw, norm: normalizeForSearch(raw) }));
  const normAliases = entry.aliases.map((raw) => ({ raw, norm: normalizeForSearch(raw) }));
  const normSummaries = Object.values(entry.summary)
    .filter(Boolean)
    .map((v) => normalizeForSearch(v!));
  const normNotes = Object.values(entry.notes)
    .filter(Boolean)
    .map((v) => normalizeForSearch(v!));
  const normDomains = entry.domains.map(normalizeForSearch);
  const normTags = normalizeForSearch(entry.tagText);

  let totalScore = 0;
  let hiddenAbbrevMatch: string | null = null;
  let hiddenAliasMatch: string | null = null;
  let matchedDirectlyInHeading = false;

  for (const token of tokens) {
    let tokenScore = 0;
    const isShortLatin = /^[a-z0-9]{1,2}$/.test(token);

    // 1. Exact standard abbreviation / alias / id
    const exactAbbrev = normAbbrevs.find((a) => a.norm === token);
    if (exactAbbrev) {
      tokenScore = Math.max(tokenScore, 120);
      if (
        !textMatchesToken(normTitle, token, isShortLatin) &&
        !textMatchesToken(visibleLocalTitle, token, isShortLatin)
      ) {
        hiddenAbbrevMatch ??= exactAbbrev.raw;
      }
    }

    const exactAlias = normAliases.find((a) => a.norm === token);
    if (exactAlias) {
      tokenScore = Math.max(tokenScore, 110);
      if (
        !textMatchesToken(normTitle, token, isShortLatin) &&
        !textMatchesToken(visibleLocalTitle, token, isShortLatin)
      ) {
        hiddenAliasMatch ??= exactAlias.raw;
      }
    }

    if (normId === token) {
      tokenScore = Math.max(tokenScore, 110);
    }

    // 2. Exact title / localized title
    if (normTitle === token || allLocalizedTitles.includes(token)) {
      tokenScore = Math.max(tokenScore, 100);
      matchedDirectlyInHeading = true;
    }

    // 3. Prefix or word-bounded match on title / localized title / aliases / abbrevs
    if (
      (!isShortLatin && (normTitle.startsWith(token) || visibleLocalTitle.startsWith(token))) ||
      (isShortLatin && (textMatchesToken(normTitle, token, true) || textMatchesToken(visibleLocalTitle, token, true)))
    ) {
      tokenScore = Math.max(tokenScore, 80);
      matchedDirectlyInHeading = true;
    } else if (
      textMatchesToken(normTitle, token, isShortLatin) ||
      textMatchesToken(visibleLocalTitle, token, isShortLatin)
    ) {
      tokenScore = Math.max(tokenScore, 65);
      matchedDirectlyInHeading = true;
    }

    if (allLocalizedTitles.some((t) => textMatchesToken(t, token, isShortLatin))) {
      tokenScore = Math.max(tokenScore, 60);
    }

    const partialAbbrev = normAbbrevs.find((a) => !isShortLatin && a.norm.startsWith(token));
    if (partialAbbrev && !exactAbbrev) {
      tokenScore = Math.max(tokenScore, 70);
      if (
        !textMatchesToken(normTitle, token, isShortLatin) &&
        !textMatchesToken(visibleLocalTitle, token, isShortLatin)
      ) {
        hiddenAbbrevMatch ??= partialAbbrev.raw;
      }
    }

    const partialAlias = normAliases.find((a) => textMatchesToken(a.norm, token, isShortLatin));
    if (partialAlias && !exactAlias) {
      tokenScore = Math.max(tokenScore, 55);
      if (
        !textMatchesToken(normTitle, token, isShortLatin) &&
        !textMatchesToken(visibleLocalTitle, token, isShortLatin)
      ) {
        hiddenAliasMatch ??= partialAlias.raw;
      }
    }

    // 4. Controlled tags & domains
    if (textMatchesToken(normTags, token, isShortLatin)) {
      tokenScore = Math.max(tokenScore, 40);
    }
    if (!isShortLatin && normDomains.some((d) => d.includes(token))) {
      tokenScore = Math.max(tokenScore, 35);
    }

    // 5. Summary & notes
    if (normSummaries.some((s) => textMatchesToken(s, token, isShortLatin))) {
      tokenScore = Math.max(tokenScore, 28);
    }
    if (normNotes.some((n) => textMatchesToken(n, token, isShortLatin))) {
      tokenScore = Math.max(tokenScore, 18);
    }

    if (tokenScore === 0) return null;
    totalScore += tokenScore;
  }

  let matchReason: MatchReason | null = null;
  if (!matchedDirectlyInHeading) {
    if (hiddenAbbrevMatch) {
      matchReason = { type: 'abbreviation', value: hiddenAbbrevMatch };
    } else if (hiddenAliasMatch) {
      matchReason = { type: 'alias', value: hiddenAliasMatch };
    }
  }

  return { score: totalScore, matchReason };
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

export function filterCatalogEntries(
  entries: SearchableEntry[],
  state: FilterState,
  locale: Locale,
): FilterResult {
  const tokens = tokenizeQuery(state.query);
  const hasQuery = tokens.length > 0;
  const openResults: ScoredEntry[] = [];
  const communityResults: ScoredEntry[] = [];

  for (const entry of entries) {
    const isCommunity = entry.access === 'community-channel';
    if (isCommunity && !state.includeCommunity) continue;

    if (!isCommunity && !matchesMultiFacet(entry, state)) continue;
    if (isCommunity && !matchesMultiFacet(entry, state, 'access')) continue;

    const scored = scoreEntryForTokens(entry, tokens, locale);
    if (!scored) continue;

    const record: ScoredEntry = {
      entry,
      score: scored.score,
      matchReason: scored.matchReason,
    };

    if (isCommunity) {
      communityResults.push(record);
    } else {
      openResults.push(record);
    }
  }

  const sortedOpen = sortScoredEntries(openResults, state.sort, hasQuery);
  const sortedCommunity = sortScoredEntries(communityResults, state.sort, hasQuery);

  return {
    openResults: sortedOpen,
    communityResults: sortedCommunity,
    matchedOpenIds: new Set(sortedOpen.map((r) => r.entry.id)),
  };
}

export function computeFacetCounts(
  entries: SearchableEntry[],
  state: FilterState,
  locale: Locale,
): FacetCounts {
  const tokens = tokenizeQuery(state.query);
  const counts: FacetCounts = {
    kind: {},
    capabilities: {},
    languages: {},
    access: {},
    subjects: {},
    communityCount: 0,
  };

  const queryMatched = entries.filter((entry) => scoreEntryForTokens(entry, tokens, locale) !== null);

  for (const entry of queryMatched) {
    if (entry.access === 'community-channel') {
      if (matchesMultiFacet(entry, state, 'access')) {
        counts.communityCount += 1;
      }
      continue;
    }

    if (matchesMultiFacet(entry, state, 'kind')) {
      for (const k of entry.kind) counts.kind[k] = (counts.kind[k] ?? 0) + 1;
    }
    if (matchesMultiFacet(entry, state, 'capabilities')) {
      for (const c of entry.capabilities) counts.capabilities[c] = (counts.capabilities[c] ?? 0) + 1;
    }
    if (matchesMultiFacet(entry, state, 'languages')) {
      for (const l of entry.languages) counts.languages[l] = (counts.languages[l] ?? 0) + 1;
    }
    if (matchesMultiFacet(entry, state, 'access')) {
      counts.access[entry.access] = (counts.access[entry.access] ?? 0) + 1;
    }
    if (matchesMultiFacet(entry, state, 'subjects')) {
      for (const s of entry.subjects) counts.subjects[s] = (counts.subjects[s] ?? 0) + 1;
    }
  }

  return counts;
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
  const group = params.get('group');

  return {
    query: (params.get('q') ?? '').trim(),
    kind: parseListParam(params, 'kind'),
    capabilities: parseListParam(params, 'cap'),
    languages: parseListParam(params, 'lang'),
    access: parseListParam(params, 'access'),
    subjects: parseListParam(params, 'subject'),
    includeCommunity: params.get('community') === '1',
    sort: sortRaw === 'alpha' || sortRaw === 'relevance' || sortRaw === 'catalogNo' ? sortRaw : 'catalogNo',
    view: viewRaw === 'ledger' ? 'ledger' : viewRaw === 'cards' ? 'cards' : DEFAULT_FILTER_STATE.view,
    group: group === 'subject' || group === 'language' ? group : DEFAULT_FILTER_STATE.group,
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
  if (state.group !== DEFAULT_FILTER_STATE.group) params.set('group', state.group);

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

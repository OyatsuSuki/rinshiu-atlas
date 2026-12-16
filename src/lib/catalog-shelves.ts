import type { GroupAxis } from './filter-engine';
import { UI_DICT, type Locale } from './i18n';
import type { CatalogItem, Taxonomy } from './schema';

const colors: Record<string, string> = {
  'digital-edition': 'edition',
  'lexicon-correspondence': 'dict',
  'oa-books-publisher': 'book',
  'digital-archive': 'library',
  'encyclopedia-papers': 'paper',
  'index-bibliography': 'index',
};

export function categoryColor(kind: string) {
  return `var(--cat-${colors[kind]}, var(--accent))`;
}

// The first matching tradition wins, independently of the order of tags in YAML.
// A reference to Kant alone (e.g. Early Modern Texts) does not imply German idealism.
const constellations: Record<string, string[]> = {
  'east-asian': ['east-asian'],
  'buddhist-indic-islamic': ['buddhist-indic', 'islamic-judaic'],
  'german-idealism': ['german-idealism'],
  'ancient-medieval': ['ancient-medieval', 'aquinas'],
  'early-modern': ['early-modern', 'spinoza', 'leibniz', 'hume'],
  'contemporary-philosophy': [
    'contemporary-philosophy',
    'phenomenology',
    'nietzsche',
    'wittgenstein',
    'arendt',
    'deleuze',
    'marx-engels',
    'kierkegaard',
  ],
  'history-of-science-philology': ['history-of-science', 'manuscripts-philology'],
};

function primaryShelf(item: CatalogItem, axis: GroupAxis) {
  if (axis === 'kind') return item.kind[0];
  if (axis === 'subject') {
    for (const [key, tags] of Object.entries(constellations)) {
      if (tags.some((tag) => item.subjects.includes(tag))) return key;
    }
    return 'general-humanities';
  }
  const [language] = item.languages;
  if (['de', 'en', 'fr'].includes(language)) return language;
  if (['la', 'grc'].includes(language)) return 'classical';
  if (['zh', 'ja'].includes(language)) return 'east-asian-lang';
  if (['sa', 'pi', 'bo', 'ar', 'he'].includes(language)) return 'indic-semitic';
  return 'european-mul';
}

function summary(
  items: CatalogItem[],
  taxonomy: Taxonomy,
  locale: Locale,
  axis: GroupAxis,
  id: string,
) {
  function ranked(key: 'capabilities' | 'subjects' | 'languages' | 'kind') {
    const counts = new Map<string, number>();
    for (const item of items) {
      const values = key === 'languages' || key === 'kind' ? item[key].slice(0, 1) : item[key];
      for (const tag of values) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return taxonomy[key]
      .filter((term) => counts.has(term.id))
      .sort((a, b) => counts.get(b.id)! - counts.get(a.id)!);
  }

  // Broad subjects recur across nearly every collection. Use capabilities
  // for kinds, scholarly subtopics for traditions, and subjects for languages.
  if (axis === 'kind')
    return ranked('capabilities')
      .slice(0, 3)
      .map((term) => term.label[locale]);
  const topics = ranked('subjects').filter((term) => {
    if (axis === 'language') return !['philosophy', 'humanities'].includes(term.id);
    if (id === 'german-idealism') return term.nativeName;
    return term.id !== id && constellations[id]?.includes(term.id);
  });
  const terms = [...topics, ...ranked('languages'), ...ranked('kind')];
  return terms.slice(0, 3).map((term) => term.label[locale]);
}

export function catalogShelves(
  items: CatalogItem[],
  taxonomy: Taxonomy,
  locale: Locale,
  axis: GroupAxis,
) {
  const t = UI_DICT[locale];
  const subjects = Object.fromEntries(
    taxonomy.subjects.map((term) => [term.id, term.label[locale]]),
  );
  const titles = {
    kind: Object.fromEntries(taxonomy.kind.map((term) => [term.id, term.label[locale]])),
    subject: {
      'german-idealism': subjects['german-idealism'],
      'contemporary-philosophy': subjects['contemporary-philosophy'],
      'early-modern': subjects['early-modern'],
      'ancient-medieval': subjects['ancient-medieval'],
      'east-asian': subjects['east-asian'],
      'buddhist-indic-islamic': t.shelfBuddhistIndicIslamic,
      'history-of-science-philology': t.shelfSciencePhilology,
      'general-humanities': t.shelfHumanities,
    },
    language: {
      de: t.shelfGerman,
      en: t.shelfEnglish,
      fr: t.shelfFrench,
      classical: t.shelfClassical,
      'east-asian-lang': t.shelfEastAsian,
      'indic-semitic': t.shelfIndicSemitic,
      'european-mul': t.shelfEuropean,
    },
  };
  const buckets = Map.groupBy(
    items.filter((item) => item.access !== 'community-channel'),
    (item) => primaryShelf(item, axis),
  );
  return Object.entries(titles[axis]).flatMap(([id, title]) => {
    const list = buckets.get(id);
    return list
      ? [{ id, title, items: list, tags: summary(list, taxonomy, locale, axis, id) }]
      : [];
  });
}

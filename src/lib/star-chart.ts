import type { CatalogItem, Taxonomy } from './schema';

export interface Star {
  kind: string;
  language: string;
  count: number;
  /** Diameter in pixels. The area of a star grows with its count. */
  size: number;
}

export const LARGEST = 34;
const SMALLEST = 4;

/** Diameter for a count, when `most` entries make the largest star. */
export const starSize = (count: number, most: number) => Math.max(SMALLEST, Math.round(LARGEST * Math.sqrt(count / most)));

export function starCounts(entries: Pick<CatalogItem, 'kind' | 'languages'>[]) {
  const counts = new Map<string, number>();
  let most = 1;
  for (const entry of entries) {
    const languages = new Set(entry.languages);
    for (const kind of new Set(entry.kind)) {
      for (const language of languages) {
        const key = `${kind}\0${language}`;
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        most = Math.max(most, count);
      }
    }
  }
  const count = (kind: string, language: string) => counts.get(`${kind}\0${language}`) ?? 0;
  return { count, most };
}

/** Counts entries by language and form. Languages with more entries come first, mixed ones last. */
export function starChart(items: CatalogItem[], taxonomy: Taxonomy) {
  const open = items.filter((item) => item.access !== 'community-channel');
  const count = (language: string, kind?: string) =>
    open.filter((item) => item.languages.includes(language) && (!kind || item.kind.includes(kind))).length;

  const languages = taxonomy.languages
    .map((term) => ({ term, count: count(term.id) }))
    .filter((column) => column.count > 0)
    .sort((a, b) => Number(a.term.id === 'mul') - Number(b.term.id === 'mul') || b.count - a.count);
  const cells = languages.flatMap(({ term }) =>
    taxonomy.kind.map((kind) => ({ language: term.id, kind: kind.id, count: count(term.id, kind.id) })),
  );
  const most = Math.max(1, ...cells.map((cell) => cell.count));
  const stars: Star[] = cells
    .filter((cell) => cell.count > 0)
    .map((cell) => ({ ...cell, size: starSize(cell.count, most) }));
  return { languages, kinds: taxonomy.kind, stars };
}

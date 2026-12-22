import { describe, expect, it } from 'vitest';
import { getCatalog } from '../src/lib/catalog';
import { starChart, starCounts } from '../src/lib/star-chart';

const { items, taxonomy } = getCatalog();

describe('star chart', () => {
  const { languages, stars } = starChart(items, taxonomy);

  it('counts what the matching filter would show', () => {
    for (const star of stars) {
      expect(star.count).toBe(items.filter((item) => item.languages.includes(star.language) && item.kind.includes(star.kind)).length);
    }
    expect(languages.map(({ count }) => count).every((count) => count > 0)).toBe(true);
    expect(languages.at(-1)?.term.id).toBe('mul');
  });

  it('counts a repeated kind and language only once per search result, just like the static chart', () => {
    const entry = { ...items[0], access: 'open' as const, kind: ['digital-edition', 'digital-edition'], languages: ['de', 'de', 'en'] };
    const results = [entry, { ...entry, id: 'second', languages: ['de'] }];
    const { count, most } = starCounts(results);
    expect(most).toBe(2);
    expect(count('digital-edition', 'de')).toBe(2);
    expect(count('digital-edition', 'en')).toBe(1);
    for (const star of starChart(results, taxonomy).stars) {
      expect(count(star.kind, star.language)).toBe(star.count);
    }
  });

  it('gives more entries a larger star, and leaves reserved entries out', () => {
    const sorted = stars.toSorted((a, b) => a.count - b.count);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].size).toBeGreaterThanOrEqual(sorted[i - 1].size);
    const reserved = { ...items[0], id: 'reserved', access: 'community-channel' as const };
    expect(starChart([...items, reserved], taxonomy)).toEqual(starChart(items, taxonomy));
  });
});

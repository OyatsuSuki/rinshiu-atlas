import { describe, expect, it } from 'vitest';
import { getCatalog } from '../src/lib/catalog';
import { starChart } from '../src/lib/star-chart';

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

  it('gives more entries a larger star, and leaves reserved entries out', () => {
    const sorted = stars.toSorted((a, b) => a.count - b.count);
    sorted.slice(1).forEach((star, i) => expect(star.size).toBeGreaterThanOrEqual(sorted[i].size));
    const reserved = { ...items[0], id: 'reserved', access: 'community-channel' as const };
    expect(starChart([...items, reserved], taxonomy)).toEqual(starChart(items, taxonomy));
  });
});

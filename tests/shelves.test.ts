import { describe, expect, it } from 'vitest';
import { getCatalog } from '../src/lib/catalog';
import {
  countActiveFacetSelections,
  parseFilterStateFromSearch,
  serializeFilterStateToSearch,
} from '../src/lib/filter-engine';
import { catalogShelves } from '../src/lib/catalog-shelves';

const { items, taxonomy, ruler } = getCatalog();

describe('home catalog shelves', () => {
  it('keeps grouping independent of filters, sorting and the result view', () => {
    for (const axis of ['subject', 'language']) {
      const state = parseFilterStateFromSearch('?group=' + axis + '&view=ledger&sort=alpha');
      expect(state.group).toBe(axis);
      expect(countActiveFacetSelections(state)).toBe(0);
      expect(parseFilterStateFromSearch(serializeFilterStateToSearch(state))).toEqual(state);
    }
    const fallback = parseFilterStateFromSearch('?group=invalid');
    expect(fallback.group).toBe('kind');
    expect(serializeFilterStateToSearch(fallback)).toBe('');
  });

  it.each(['kind', 'subject', 'language'] as const)(
    'partitions all open entries exactly once by %s',
    (axis) => {
      const privateEntry = { ...items[0], id: 'reserved', access: 'community-channel' as const };
      const shelves = catalogShelves([...items, privateEntry], taxonomy, 'en', axis);
      const ids = shelves.flatMap((shelf) => shelf.items.map((item) => item.id));
      expect(ids.sort()).toEqual(items.map((item) => item.id).sort());
      for (const shelf of shelves) {
        expect(shelf.title.length).toBeGreaterThan(0);
        expect(new Set(shelf.tags).size).toBeGreaterThanOrEqual(3);
        expect(shelf.tags.length).toBeLessThanOrEqual(4);
        expect(shelf.items.length).toBeGreaterThanOrEqual(8);
      }
      if (axis === 'kind') {
        expect(
          shelves.map(({ id, items }) => ({ kindId: id, itemIds: items.map((item) => item.id) })),
        ).toEqual(ruler.segments);
      } else if (axis === 'subject') {
        expect(shelves).toHaveLength(8);
      } else {
        expect(shelves.map(({ id, items }) => [id, items.length])).toEqual([
          ['de', 68],
          ['en', 48],
          ['fr', 25],
          ['classical', 17],
          ['east-asian-lang', 17],
          ['indic-semitic', 9],
          ['european-mul', 14],
        ]);
      }
    },
  );

  it('prefers a tradition to generic philology and distinguishes a Kant reference from German idealism', () => {
    const shelves = catalogShelves(items, taxonomy, 'zh', 'subject');
    const shelfOf = (id: string) => shelves.find((s) => s.items.some((i) => i.id === id))?.id;
    expect(shelfOf('chinese-text-project-ctext')).toBe('east-asian');
    expect(shelfOf('buddhist-digital-resource-center-bdrc-buda')).toBe('east-asian');
    expect(shelfOf('digital-corpus-of-sanskrit-dcs')).toBe('buddhist-indic-islamic');
    expect(shelfOf('early-modern-texts')).toBe('early-modern');
    expect(shelfOf('kant-atlas')).toBe('german-idealism');
  });

  it('distinguishes kinds by available tools and surfaces the scholars inside a constellation', () => {
    const kinds = catalogShelves(items, taxonomy, 'en', 'kind');
    expect(kinds.find((s) => s.id === 'digital-archive')?.tags).toContain('Facsimiles & Scans');
    expect(kinds.find((s) => s.id === 'lexicon-correspondence')?.tags).toContain(
      'Lexicon & Lemmata',
    );
    const subjects = catalogShelves(items, taxonomy, 'en', 'subject');
    expect(subjects.find((s) => s.id === 'german-idealism')?.tags).toContain('Hegel');
    expect(subjects.find((s) => s.id === 'early-modern')?.tags).toContain('Hume');
  });
});

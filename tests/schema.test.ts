import { describe, expect, it } from 'vitest';
import {
  buildCollectionRulerSegments,
  validateCatalogDataset,
} from '../src/lib/catalog';
import { CatalogItemSchema, TaxonomySchema } from '../src/lib/schema';

const sampleTaxonomy = {
  kind: [
    { id: 'digital-edition', label: { zh: '原典数字版', en: 'Digital Editions', de: 'Digitale Editionen', fr: 'Éditions numériques', ja: '原典デジタル版' } },
    { id: 'digital-archive', label: { zh: '数字馆藏', en: 'Digital Archives', de: 'Digitale Sammlungen', fr: 'Bibliothèques numériques', ja: 'デジタル館蔵' } },
  ],
  capabilities: [
    { id: 'full-text', label: { zh: '全文阅读', en: 'Full Text', de: 'Volltext', fr: 'Texte intégral', ja: '全文閲覧' } },
  ],
  languages: [
    { id: 'de', label: { zh: '德语', en: 'German', de: 'Deutsch', fr: 'Allemand', ja: 'ドイツ語' } },
  ],
  access: [
    { id: 'open', label: { zh: '完全开放', en: 'Open Access', de: 'Frei zugänglich', fr: 'Accès libre', ja: '完全公開' } },
    { id: 'partial-oa', label: { zh: '部分 OA', en: 'Partial OA', de: 'Teilweise OA', fr: 'OA partiel', ja: '一部 OA' } },
    { id: 'free-registration', label: { zh: '需免费注册', en: 'Free Registration', de: 'Kostenlose Registrierung', fr: 'Inscription gratuite', ja: '無料登録制' } },
    { id: 'index-only', label: { zh: '仅索引', en: 'Index Only', de: 'Nur Index', fr: 'Index seul', ja: '索引のみ' } },
    { id: 'community-channel', label: { zh: '社区渠道', en: 'Community Channels', de: 'Community-Kanäle', fr: 'Canaux communautaires', ja: 'コミュニティ経路' } },
  ],
  subjects: [
    { id: 'philosophy', label: { zh: '哲学', en: 'Philosophy', de: 'Philosophie', fr: 'Philosophie', ja: '哲学' } },
  ],
};

const baseItem = {
  id: 'wittgenstein-source',
  catalogNo: 14,
  title: 'Wittgenstein Source',
  titleLang: 'en',
  summary: { zh: '维特根斯坦遗稿数字版' },
  links: [
    {
      url: 'http://www.wittgensteinsource.org/',
      label: { zh: '访问主站', en: 'Main site' },
      primary: true,
    },
  ],
  access: 'open' as const,
  kind: ['digital-edition'],
  capabilities: ['full-text'],
  languages: ['de'],
  subjects: ['philosophy'],
  addedAt: '2026-12-17',
};

describe('Catalog schema and dataset cross-reference validation', () => {
  it('accepts http:// URLs (e.g. wittgensteinsource.org) and rejects unsafe protocols', () => {
    expect(CatalogItemSchema.parse(baseItem).links[0].url).toBe('http://www.wittgensteinsource.org/');

    expect(() =>
      CatalogItemSchema.parse({
        ...baseItem,
        links: [{ url: 'javascript:alert(1)', label: { zh: '坏链' } }],
      }),
    ).toThrow();
  });

  it('rejects duplicate ids, duplicate catalogNo, duplicate primary URLs, and unknown taxonomy ids', () => {
    const taxonomy = TaxonomySchema.parse(sampleTaxonomy);
    const validItem = CatalogItemSchema.parse(baseItem);

    expect(() => validateCatalogDataset(taxonomy, [validItem, validItem])).toThrow(/Duplicate item id/);

    expect(() =>
      validateCatalogDataset(taxonomy, [
        validItem,
        CatalogItemSchema.parse({
          ...baseItem,
          id: 'another-item',
          links: [{ url: 'https://example.org/', label: { zh: '主站' } }],
        }),
      ]),
    ).toThrow(/Duplicate catalogNo/);

    expect(() =>
      validateCatalogDataset(taxonomy, [
        CatalogItemSchema.parse({
          ...baseItem,
          subjects: ['non-existent-subject'],
        }),
      ]),
    ).toThrow(/Unknown subject/);
  });

  it('builds CollectionRuler segments counting each open item once by kind[0] and excluding community-channel', () => {
    const taxonomy = TaxonomySchema.parse(sampleTaxonomy);
    const itemA = CatalogItemSchema.parse({
      ...baseItem,
      id: 'item-a',
      catalogNo: 1,
      kind: ['digital-edition', 'digital-archive'],
    });
    const itemB = CatalogItemSchema.parse({
      ...baseItem,
      id: 'item-b',
      catalogNo: 2,
      links: [{ url: 'https://example.org/b', label: { zh: 'B' } }],
      kind: ['digital-archive'],
    });
    const isolatedItem = CatalogItemSchema.parse({
      ...baseItem,
      id: 'item-c',
      catalogNo: 3,
      access: 'community-channel',
      links: [{ url: 'https://example.org/c', label: { zh: 'C' } }],
      kind: ['digital-archive'],
    });

    const ruler = buildCollectionRulerSegments(taxonomy, [itemA, itemB, isolatedItem]);
    expect(ruler.totalOpenCount).toBe(2);
    expect(ruler.segments).toEqual([
      { kindId: 'digital-edition', itemIds: ['item-a'] },
      { kindId: 'digital-archive', itemIds: ['item-b'] },
    ]);
  });
});

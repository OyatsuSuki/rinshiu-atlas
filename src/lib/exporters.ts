import { getPrimaryLinks, type CatalogDataset, type CollectionRulerData } from './catalog';
import type { SearchableEntry } from './filter-engine';
import { formatCatalogNo, LOCALES } from './i18n';
import type { CatalogItem, Taxonomy } from './schema';

export interface CatalogJsonPayload {
  schemaVersion: '1.0';
  generatedAt: string;
  license: 'CC-BY-4.0';
  licenseUrl: string;
  source: string;
  totalOpenItems: number;
  taxonomy: Taxonomy;
  items: CatalogItem[];
}

export interface SearchIndexPayload {
  generatedAt: string;
  totalOpenCount: number;
  ruler: CollectionRulerData;
  entries: SearchableEntry[];
}

function buildTagSearchText(item: CatalogItem, taxonomy: Taxonomy): string {
  const byId = new Map<string, string[]>();
  for (const list of [
    taxonomy.kind,
    taxonomy.capabilities,
    taxonomy.languages,
    taxonomy.access,
    taxonomy.subjects,
  ]) {
    for (const term of list) {
      const names = LOCALES.map((l) => term.label[l]);
      if (term.nativeName) names.push(term.nativeName);
      byId.set(term.id, names);
    }
  }

  const parts: string[] = [];
  for (const id of [...item.kind, ...item.capabilities, ...item.languages, item.access, ...item.subjects]) {
    parts.push(id);
    const labels = byId.get(id);
    if (labels) parts.push(...labels);
  }
  return parts.join(' ');
}

export function toSearchableEntries(dataset: CatalogDataset): SearchableEntry[] {
  return dataset.items.map((item) => ({
    id: item.id,
    catalogNo: item.catalogNo,
    title: item.title,
    titleLang: item.titleLang,
    localizedTitle: item.localizedTitle ?? {},
    abbreviations: item.abbreviations,
    aliases: item.aliases,
    summary: item.summary,
    notes: item.notes ?? {},
    domains: Array.from(new Set(item.links.map((l) => new URL(l.url).hostname))),
    access: item.access,
    kind: item.kind,
    capabilities: item.capabilities,
    languages: item.languages,
    subjects: item.subjects,
    tagText: buildTagSearchText(item, dataset.taxonomy),
  }));
}

export function buildCatalogJsonPayload(
  dataset: CatalogDataset,
  generatedAt = new Date().toISOString().slice(0, 10),
): CatalogJsonPayload {
  return {
    schemaVersion: '1.0',
    generatedAt,
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    source: 'https://atlas.rinshiu.com/',
    totalOpenItems: dataset.ruler.totalOpenCount,
    taxonomy: dataset.taxonomy,
    items: dataset.items,
  };
}

export function buildSearchIndexPayload(
  dataset: CatalogDataset,
  generatedAt = new Date().toISOString().slice(0, 10),
): SearchIndexPayload {
  return {
    generatedAt,
    totalOpenCount: dataset.ruler.totalOpenCount,
    ruler: dataset.ruler,
    entries: toSearchableEntries(dataset),
  };
}

export function buildLlmsTxt(dataset: CatalogDataset): string {
  const openItems = dataset.items.filter((item) => item.access !== 'community-channel');
  const lines: string[] = [
    '# RINSHIU Atlas',
    '',
    '> Multilingual open academic literature signpost directory (ZH / EN / DE / FR / JA).',
    '> Curated catalog of open digital editions, scholarly lexica, correspondence indexes, open-access books & publishers, digital archives, encyclopedias, and research repositories.',
    '',
    '- Website: https://atlas.rinshiu.com/',
    '- Machine-readable full catalog (JSON, CC BY 4.0): https://atlas.rinshiu.com/catalog.json',
    '- Main observatory & long-form essays: https://rinshiu.com/',
    `- Open items indexed: ${openItems.length}`,
    '- Data license: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)',
    '',
  ];

  const kindMap = new Map(dataset.taxonomy.kind.map((k) => [k.id, k]));
  for (const segment of dataset.ruler.segments) {
    const kindTerm = kindMap.get(segment.kindId);
    const heading = kindTerm ? `${kindTerm.label.en} / ${kindTerm.label.zh}` : segment.kindId;
    lines.push(`## ${heading}`, '');

    for (const id of segment.itemIds) {
      const item = openItems.find((entry) => entry.id === id);
      if (!item) continue;
      const primary = getPrimaryLinks(item)[0];
      const no = formatCatalogNo(item.catalogNo);
      const abbrevSuffix = item.abbreviations.length > 0 ? ` [${item.abbreviations.join(', ')}]` : '';
      const summaryEn = item.summary.en ?? item.summary.zh ?? '';
      lines.push(
        `- [${no}] [${item.title}](${primary.url})${abbrevSuffix} (${item.access}) — ${summaryEn} | Record: https://atlas.rinshiu.com/item/${item.id}/`,
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}

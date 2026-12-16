import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import {
  CatalogItemSchema,
  TaxonomySchema,
  type CatalogItem,
  type CatalogLink,
  type Taxonomy,
} from './schema';

export interface CollectionRulerSegment {
  kindId: string;
  itemIds: string[];
}

export interface CollectionRulerData {
  totalOpenCount: number;
  segments: CollectionRulerSegment[];
}

export interface CatalogDataset {
  taxonomy: Taxonomy;
  items: CatalogItem[];
  ruler: CollectionRulerData;
}

export function normalizeUrlKey(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol.toLowerCase()}//${host}${pathname}${parsed.search}`;
}

export function getPrimaryLinks(item: CatalogItem): CatalogLink[] {
  const explicit = item.links.filter((link) => link.primary === true);
  return explicit.length > 0 ? explicit : [item.links[0]];
}

export function getSecondaryLinks(item: CatalogItem): CatalogLink[] {
  const primaries = new Set(getPrimaryLinks(item));
  return item.links.filter((link) => !primaries.has(link));
}

export function validateCatalogDataset(taxonomy: Taxonomy, items: CatalogItem[]): void {
  const validKinds = new Set(taxonomy.kind.map((t) => t.id));
  const validCaps = new Set(taxonomy.capabilities.map((t) => t.id));
  const validLangs = new Set(taxonomy.languages.map((t) => t.id));
  const validAccess = new Set(taxonomy.access.map((t) => t.id));
  const validSubjects = new Set(taxonomy.subjects.map((t) => t.id));

  const seenIds = new Set<string>();
  const seenCatalogNos = new Set<number>();
  const seenPrimaryUrls = new Set<string>();

  for (const item of items) {
    if (seenIds.has(item.id)) {
      throw new Error(`Duplicate item id: ${item.id}`);
    }
    seenIds.add(item.id);

    if (item.catalogNo != null) {
      if (seenCatalogNos.has(item.catalogNo)) {
        throw new Error(`Duplicate catalogNo: ${item.catalogNo} (item ${item.id})`);
      }
      seenCatalogNos.add(item.catalogNo);
    }

    if (!validAccess.has(item.access)) {
      throw new Error(`Unknown access tier "${item.access}" in item ${item.id}`);
    }

    for (const k of item.kind) {
      if (!validKinds.has(k)) {
        throw new Error(`Unknown kind "${k}" in item ${item.id}`);
      }
    }
    for (const c of item.capabilities) {
      if (!validCaps.has(c)) {
        throw new Error(`Unknown capability "${c}" in item ${item.id}`);
      }
    }
    for (const l of item.languages) {
      if (!validLangs.has(l)) {
        throw new Error(`Unknown language "${l}" in item ${item.id}`);
      }
    }
    for (const s of item.subjects) {
      if (!validSubjects.has(s)) {
        throw new Error(`Unknown subject "${s}" in item ${item.id}`);
      }
    }

    const firstPrimary = getPrimaryLinks(item)[0];
    const urlKey = normalizeUrlKey(firstPrimary.url);
    if (seenPrimaryUrls.has(urlKey)) {
      throw new Error(`Duplicate primary URL "${firstPrimary.url}" in item ${item.id}`);
    }
    seenPrimaryUrls.add(urlKey);
  }
}

export function buildCollectionRulerSegments(
  taxonomy: Taxonomy,
  items: CatalogItem[],
): CollectionRulerData {
  const openItems = items.filter((item) => item.access !== 'community-channel');
  const buckets = new Map<string, string[]>();

  for (const term of taxonomy.kind) {
    buckets.set(term.id, []);
  }

  for (const item of openItems) {
    const primaryKind = item.kind[0];
    const bucket = buckets.get(primaryKind);
    if (bucket) {
      bucket.push(item.id);
    }
  }

  const segments: CollectionRulerSegment[] = [];
  for (const term of taxonomy.kind) {
    const itemIds = buckets.get(term.id) ?? [];
    if (itemIds.length > 0) {
      segments.push({ kindId: term.id, itemIds });
    }
  }

  return {
    totalOpenCount: openItems.length,
    segments,
  };
}

let cachedDataset: CatalogDataset | null = null;

export function loadCatalogFromDir(rootDir = process.cwd(), useCache = false): CatalogDataset {
  if (useCache && cachedDataset) {
    return cachedDataset;
  }

  const taxonomyPath = path.join(rootDir, 'data', 'taxonomy.yaml');
  const itemsDir = path.join(rootDir, 'data', 'items');

  const rawTaxonomy = YAML.parse(fs.readFileSync(taxonomyPath, 'utf-8'));
  const taxonomy = TaxonomySchema.parse(rawTaxonomy);

  const files = fs
    .readdirSync(itemsDir)
    .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
    .sort();

  const items: CatalogItem[] = files.map((file) => {
    const filePath = path.join(itemsDir, file);
    const parsed = YAML.parse(fs.readFileSync(filePath, 'utf-8'));
    const item = CatalogItemSchema.parse(parsed);
    const stem = file.replace(/\.ya?ml$/i, '');
    if (item.id !== stem) {
      throw new Error(`Filename "${file}" does not match item.id "${item.id}"`);
    }
    return item;
  });

  items.sort((a, b) => {
    if (a.catalogNo != null && b.catalogNo != null) return a.catalogNo - b.catalogNo;
    if (a.catalogNo != null) return -1;
    if (b.catalogNo != null) return 1;
    return a.title.localeCompare(b.title);
  });

  validateCatalogDataset(taxonomy, items);
  const ruler = buildCollectionRulerSegments(taxonomy, items);

  const dataset: CatalogDataset = { taxonomy, items, ruler };
  if (useCache) {
    cachedDataset = dataset;
  }
  return dataset;
}

export function getCatalog(): CatalogDataset {
  return loadCatalogFromDir(process.cwd(), true);
}

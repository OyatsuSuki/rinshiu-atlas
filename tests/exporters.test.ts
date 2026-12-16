import { describe, expect, it } from 'vitest';
import { loadCatalogFromDir } from '../src/lib/catalog';
import {
  buildCatalogJsonPayload,
  buildLlmsTxt,
  buildSearchIndexPayload,
} from '../src/lib/exporters';

describe('Open data exporters (/catalog.json, /llms.txt, /search-index.json)', () => {
  it('builds a CC BY 4.0 versioned catalog.json snapshot with all 198 open items', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const payload = buildCatalogJsonPayload(dataset);

    expect(payload.schemaVersion).toBe('1.0');
    expect(payload.license).toBe('CC-BY-4.0');
    expect(payload.source).toBe('https://atlas.rinshiu.com/');
    expect(payload.totalOpenItems).toBe(198);
    expect(payload.items.length).toBe(198);
    expect(payload.taxonomy.kind.length).toBeGreaterThanOrEqual(5);
  });

  it('builds an AI-agent-friendly llms.txt index referencing catalog.json and all open items', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const llms = buildLlmsTxt(dataset);

    expect(llms).toContain('# RINSHIU Atlas');
    expect(llms).toContain('https://atlas.rinshiu.com/catalog.json');
    expect(llms).toContain('CC BY 4.0');
    expect(llms).toContain('Edition Deutscher Idealismus');
    expect(llms).toContain('Kant Atlas');
    expect(llms).toContain('Stanford Encyclopedia of Philosophy');
  });

  it('builds a compact client search-index.json matching SearchableEntry shape', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const index = buildSearchIndexPayload(dataset);

    expect(index.totalOpenCount).toBe(198);
    expect(index.entries.length).toBe(198);
    expect(index.ruler.segments.length).toBeGreaterThanOrEqual(5);
    const kant = index.entries.find((e) => e.id === 'kant-atlas');
    expect(kant?.abbreviations).toContain('AA');
    expect(kant?.domains).toContain('kantatlas.com');
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCatalogFromDir, normalizeUrlKey } from '../src/lib/catalog';
import { DEFAULT_FILTER_STATE, filterCatalogEntries, type SearchableEntry } from '../src/lib/filter-engine';
import { LOCALES } from '../src/lib/i18n';
import { getPreviewManifest } from '../src/lib/previews';

const EXPECTED_OPEN_COUNT = 270;
// A recovered site can gain a preview, but an unrelated site must not silently lose one.
const REVIEWED_PREVIEW_FALLBACKS = new Set([
  'aau-klagenfurt-netlibrary',
  'bible-com',
  'bnf-catalogue-general',
  'cairn-info',
  'clavius-notre-dame',
  'datacite-commons',
  'dnb-katalog',
  'e-rara',
  'erasmus-research-portal',
  'gwlb-digitale-sammlungen',
  'hal',
  'heidelberg-university-publishing-heiup',
  'heidok-heidelberger-dokumentenserver',
  'internet-sacred-text-archive',
  'library-of-congress-digital-collections',
  'openalex',
  'phi-classical-latin-texts',
  'sedici-unlp',
  'ub-frankfurt-digitale-sammlungen',
  'zobodat',
]);

const ORIGINAL_60_URLS = [
  // Section 1 (2)
  'https://www.idealismedition.com/',
  'https://kantatlas.com/',
  // Section 2 (10)
  'https://korpora.org/kant/main.html',
  'https://kant.bbaw.de/de',
  'https://schelling.badw.de/start',
  'https://jwo.saw-leipzig.de/',
  'https://www.leibnizedition.de/de/',
  'https://schleiermacher-digital.de/',
  'https://marxengelswerke.de/buecher/',
  'https://megadigital.bbaw.de/',
  'https://philosophyfaculty.ucsd.edu/faculty/ctolley/texts/fichte.html',
  'https://onlinebooks.library.upenn.edu/webbin/serial?id=kantstudien',
  // Section 3 (10)
  'https://www.nietzschesource.org/',
  'http://www.wittgensteinsource.org/',
  'https://hannah-arendt-edition.net/home',
  'https://davidhume.org/',
  'https://tekster.kb.dk/sks',
  'https://teol.ku.dk/skc/sks/',
  'https://spinozaweb.org/',
  'https://ethicadb.org/',
  'https://www.corpusthomisticum.org/',
  'https://correspsearch.net/en/home.html',
  // Section 4 (23)
  'https://library.oapen.org/',
  'https://www.doabooks.org/',
  'https://www.fwf.ac.at/entdecken/fwf-e-book-library',
  'https://books.openedition.org/',
  'https://journals.openedition.org/',
  'https://www.nomos-shop.de/',
  'https://www.inlibra.com/de/',
  'https://www.mohrsiebeck.com/',
  'https://www.mohrsiebeck.com/open-access/',
  'https://www.degruyterbrill.com/',
  'https://www.transcript-verlag.de/',
  'https://www.transcript-open.de/',
  'https://www.schwabe.ch/',
  'https://www.schwabeonline.ch/',
  'https://www.wallstein-verlag.de/open-access.html',
  'https://meiner-elibrary.de/',
  'https://www.klostermann.de/',
  'https://www.vr-elibrary.de/',
  'https://link.springer.com/',
  'https://www.openbookpublishers.com/',
  'https://direct.mit.edu/books',
  'https://www.luminosoa.org/',
  'https://www.jstor.org/open/',
  // Section 5 (15)
  'https://www.digitale-sammlungen.de/en/',
  'https://gdz.sub.uni-goettingen.de/de/',
  'https://www.deutschestextarchiv.de/',
  'https://textgridrep.org/',
  'https://www.deutsche-digitale-bibliothek.de/',
  'https://gallica.bnf.fr/',
  'https://www.persee.fr/',
  'https://dl.ndl.go.jp/',
  'https://cir.nii.ac.jp/',
  'https://www.jstage.jst.go.jp/',
  'https://www.perseus.tufts.edu/hopper/',
  'https://archive.org/',
  'https://plato.stanford.edu/',
  'https://philpapers.org/',
  'https://philarchive.org/',
];

describe('V1 seed catalog data integrity and 60-URL completeness', () => {
  it('loads the full public catalog with contiguous numbers and five-language summaries', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    expect(dataset.items.length).toBe(EXPECTED_OPEN_COUNT);
    expect(dataset.ruler.totalOpenCount).toBe(EXPECTED_OPEN_COUNT);

    const nos = dataset.items.map((item) => item.catalogNo);
    expect(nos).toEqual(Array.from({ length: EXPECTED_OPEN_COUNT }, (_, i) => i + 1));

    for (const item of dataset.items) {
      for (const locale of LOCALES) {
        expect(item.summary[locale], `Missing ${locale} summary in ${item.id}`).toBeTruthy();
      }
    }
  });

  it('preserves 100% of the 60 original URLs across primary and secondary entry links', () => {
    expect(ORIGINAL_60_URLS.length).toBe(60);
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const indexedUrls = new Set<string>();
    for (const item of dataset.items) {
      for (const link of item.links) {
        indexedUrls.add(normalizeUrlKey(link.url));
      }
    }

    const missing = ORIGINAL_60_URLS.filter((url) => !indexedUrls.has(normalizeUrlKey(url)));
    expect(missing).toEqual([]);
  });

  it('retrieves flagship entries accurately via scholarly queries and sigils', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const searchable: SearchableEntry[] = dataset.items.map((item) => ({
      id: item.id,
      catalogNo: item.catalogNo,
      title: item.title,
      titleLang: item.titleLang,
      localizedTitle: item.localizedTitle ?? {},
      abbreviations: item.abbreviations,
      aliases: item.aliases,
      summary: item.summary,
      notes: item.notes ?? {},
      domains: item.links.map((l) => new URL(l.url).hostname),
      access: item.access,
      kind: item.kind,
      capabilities: item.capabilities,
      languages: item.languages,
      subjects: item.subjects,
      tagText: [...item.kind, ...item.capabilities, ...item.languages, ...item.subjects].join(' '),
    }));

    const checkHit = (query: string, expectedId: string) => {
      const res = filterCatalogEntries(searchable, { ...DEFAULT_FILTER_STATE, query }, 'zh');
      expect(res.openResults.map((r) => r.entry.id), `Query "${query}" should hit "${expectedId}"`).toContain(expectedId);
    };

    checkHit('AA', 'kant-atlas');
    checkHit('AA', 'bonner-kant-korpus');
    checkHit('MEGA', 'mega-digital');
    checkHit('MEW', 'mew-digital');
    checkHit('世界时代', 'schelling-nachlass-badw');
    checkHit('Soren', 'soren-kierkegaards-skrifter');
    checkHit('Persee', 'persee');
    checkHit('Bohlau', 'vr-elibrary');
    checkHit('SEP', 'stanford-encyclopedia-of-philosophy');
    checkHit('LSJ', 'perseus-digital-library');
    checkHit('Deleuze', 'webdeleuze');
    checkHit('德勒兹', 'webdeleuze');
    checkHit('Purdue', 'deleuze-seminars-purdue');
    checkHit('德勒兹', 'deleuze-seminars-purdue');
    checkHit('heiDOK', 'heidok-heidelberger-dokumentenserver');
    checkHit('Husserl', 'digitalhusserl');
    checkHit('MWG', 'mwg-digital-max-weber-gesamtausgabe');
    checkHit('CTEXT', 'chinese-text-project-ctext');
    checkHit('Sefaria', 'sefaria');
    checkHit('SMP', 'shanghai-municipal-police-files');
    checkHit('M1750', 'shanghai-municipal-police-files');
    checkHit('工部局', 'shanghai-municipal-police-files');
    checkHit('GP', 'leibniz-online-harvard');
    checkHit('Gerhardt', 'leibniz-online-harvard');
    checkHit('莱布尼茨', 'leibniz-online-harvard');
    checkHit('ATSS', 'iliesi-atss');
    checkHit('Ge II', 'iliesi-atss');
    checkHit('Nagelate schriften', 'dbnl');
    checkHit('Hyper-Ethique', 'hyper-spinoza');
    checkHit('斯宾诺莎书信', 'spinoza-et-nous');
    checkHit('L&S', 'gadsden-classics');
    checkHit('Paul Shorey', 'scriptura');
    checkHit('SUMMA UPSA', 'summa-upsa');
    checkHit('Reinhold', 'edition-deutscher-idealismus');
    checkHit('Maimon', 'edition-deutscher-idealismus');
    checkHit('Goethe', 'edition-deutscher-idealismus');
    checkHit('Scaife ATLAS', 'perseus-digital-library');
    checkHit('NCID', 'cinii-research');
    checkHit('Humanitext', 'humanitext-reader');
    checkHit('CAG', 'humanitext-reader');
    checkHit('CLD', 'cld-bbaw');
    checkHit('Frühromantik', 'briefe-der-romantik');
    checkHit('Schopenhauer', 'ub-frankfurt-digitale-sammlungen');
    checkHit('UB Frankfurt', 'ub-frankfurt-digitale-sammlungen');
    checkHit('BAdW', 'badw-publikationen');
    checkHit('Augustinus', 'augustinus-it');
    checkHit('Weimarer Ausgabe', 'luther-weimarer-ausgabe-maartenluther');
    checkHit('Théâtre classique', 'theatre-classique');
    checkHit('Académie française', 'dictionnaire-academie-francaise');
    checkHit('textlog', 'textlog');
    checkHit('Numdam', 'numdam');
    checkHit('Biblija', 'biblija-net');
    checkHit('YouVersion', 'bible-com');
    checkHit('ZOBODAT', 'zobodat');
    checkHit('UB Klagenfurt', 'aau-klagenfurt-netlibrary');
    checkHit('Wikimedia Commons', 'wikimedia-commons');
    checkHit('Library of Congress', 'library-of-congress-digital-collections');
    checkHit('HAL', 'hal');
    checkHit('OpenAlex', 'openalex');
    checkHit('Open Library', 'open-library');
    checkHit('DNB', 'dnb-katalog');
    checkHit('Crossref', 'crossref');
    checkHit('DataCite', 'datacite-commons');
    checkHit('Cairn', 'cairn-info');
  });

  it('tracks a valid preview record for every catalog item and verifies every captured WebP exists on disk', () => {
    const dataset = loadCatalogFromDir(process.cwd(), false);
    const manifest = getPreviewManifest();
    const itemIds = new Set(dataset.items.map((item) => item.id));

    expect(Object.keys(manifest).sort()).toEqual([...itemIds].sort());

    let capturedCount = 0;
    for (const item of dataset.items) {
      const entry = manifest[item.id];
      expect(entry, `Missing preview manifest entry for ${item.id}`).toBeDefined();
      if (entry.status === 'captured') {
        capturedCount += 1;
        expect(entry.src).toBe(`/previews/${item.id}.webp`);
        const filePath = path.join(process.cwd(), 'public', entry.src!.replace(/^\//, ''));
        expect(fs.existsSync(filePath), `Missing preview asset ${filePath}`).toBe(true);
        expect(fs.statSync(filePath).size, `Empty preview asset ${filePath}`).toBeGreaterThan(1024);
      } else {
        expect(entry.status).toBe('fallback');
        expect(REVIEWED_PREVIEW_FALLBACKS.has(item.id), `Unexpected fallback for ${item.id}`).toBe(true);
        expect(entry.reason, `Missing fallback reason for ${item.id}`).toBeTruthy();
      }
    }

    expect(capturedCount).toBeGreaterThanOrEqual(EXPECTED_OPEN_COUNT - REVIEWED_PREVIEW_FALLBACKS.size);
  });
});

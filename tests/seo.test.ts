import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getCatalog } from '../src/lib/catalog';
import { LOCALES, type Locale } from '../src/lib/i18n';
import { serializeJsonLd } from '../src/lib/seo';

const site = 'https://atlas.rinshiu.com';
const { items, taxonomy } = getCatalog();
const visible = items.filter((item) => item.access !== 'community-channel');
const pathFor = (locale: Locale, path: string) => locale === 'zh' ? path : `/${locale}${path}`;
const read = (path: string) => readFileSync(`dist/${path}`, 'utf8');
const head = (path: string) => read(`${path.slice(1)}index.html`).split('</head>')[0];
const xml = read('sitemap-0.xml');
const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
const dates = new Map(entries.map(([, url, date]) => [url, date?.slice(0, 10)]));
const latest = (group: typeof items) => group.flatMap((item) => item.verifiedAt ?? []).sort().at(-1);

it('lists only public pages and uses each resource or collection’s own verification date', () => {
  expect(xml.includes('/submit/')).toBe(false);
  expect(dates.size).toBe((visible.length + taxonomy.subjects.length + 2) * LOCALES.length);
  expect(entries.length).toBe(dates.size);
  for (const locale of LOCALES) {
    const home = site + pathFor(locale, '/');
    expect(dates.get(home)).toBe(latest(visible));
    expect(dates.has(home + 'about/')).toBe(true);
    for (const item of visible) {
      const url = home + `item/${item.id}/`;
      expect(dates.has(url), url).toBe(true);
      expect(dates.get(url), url).toBe(item.verifiedAt);
    }
    for (const topic of taxonomy.subjects) {
      const url = home + `topic/${topic.id}/`;
      expect(dates.has(url), url).toBe(true);
      expect(dates.get(url), url).toBe(latest(visible.filter((item) => item.subjects.includes(topic.id))));
    }
  }
});

it('fills the CSP script hashes without treating JSON-LD as executable code', () => {
  const headers = read('_headers');
  expect(headers).not.toContain('{inline-scripts}');
  expect(headers).toMatch(/script-src 'self' 'sha256-[^']+'/);
  for (const [, attrs, code] of head('/').matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!code || attrs.includes('src=')) continue;
    const hash = `'sha256-${createHash('sha256').update(code).digest('base64')}'`;
    expect(headers.includes(hash)).toBe(!attrs.includes('application/ld+json'));
  }
});

it('escapes script delimiters and line separators without losing catalog text', () => {
  const value = { name: '</script><script>&\u2028\u2029' };
  const encoded = serializeJsonLd(value);
  expect(encoded).not.toMatch(/[<>&\u2028\u2029]/);
  expect(JSON.parse(encoded)).toEqual(value);
});

it('keeps the error page out of search results', () => {
  const html = read('404.html').split('</head>')[0];
  expect(html).toContain('name="robots" content="noindex"');
  expect(html).not.toMatch(/rel="canonical"|hreflang=|property="og:url"/);
});

describe.each(LOCALES)('%s search metadata', (locale) => {
  const home = site + pathFor(locale, '/');
  it('keeps canonical, Open Graph and all five alternate links in sync', () => {
    for (const path of ['/', '/topic/kant/', '/item/kant-atlas/', '/about/']) {
      const html = head(pathFor(locale, path));
      const url = site + pathFor(locale, path);
      expect(html).toContain(`rel="canonical" href="${url}"`);
      expect(html).toContain(`property="og:url" content="${url}"`);
      expect(html).toContain('name="applicable-device" content="pc,mobile"');
      for (const lang of LOCALES) {
        expect(html).toContain(`hreflang="${lang}" href="${site + pathFor(lang, path)}"`);
      }
      expect(html).toContain(`hreflang="x-default" href="${site + path}"`);
    }
  });

  it('excludes submission forms from indexing', () => {
    const html = head(pathFor(locale, '/submit/'));
    expect(html).toContain('name="robots" content="noindex"');
    expect(html).not.toMatch(/rel="canonical"|hreflang=|property="og:url"/);
  });

  it('describes the visible collection, topic and resource in JSON-LD', () => {
    const nodes = (path: string) => {
      const raw = head(pathFor(locale, path)).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
      expect(raw).toBeDefined();
      expect(raw).not.toMatch(/[<>&\u2028\u2029]/);
      return JSON.parse(raw!);
    };
    const collection = (url: string, count: number) => expect.objectContaining({
      '@type': 'CollectionPage', url, inLanguage: locale,
      mainEntity: expect.objectContaining({ '@type': 'ItemList', numberOfItems: count }),
    });
    const crumbs = (url: string) => expect.objectContaining({
      '@type': 'BreadcrumbList',
      itemListElement: [
        expect.objectContaining({ position: 1, item: home }),
        expect.objectContaining({ position: 2, item: url }),
      ],
    });
    expect(nodes('/')).toEqual(expect.arrayContaining([
      expect.objectContaining({ '@type': 'WebSite', url: home, inLanguage: locale }),
      collection(home, visible.length),
    ]));
    const topic = home + 'topic/kant/';
    expect(nodes('/topic/kant/')).toEqual(expect.arrayContaining([
      collection(topic, visible.filter((item) => item.subjects.includes('kant')).length), crumbs(topic),
    ]));
    const url = home + 'item/kant-atlas/';
    const item = visible.find((entry) => entry.id === 'kant-atlas')!;
    expect(nodes('/item/kant-atlas/')).toEqual(expect.arrayContaining([
      expect.objectContaining({
        '@type': 'WebPage', url, inLanguage: locale,
        mainEntity: expect.objectContaining({
          '@type': 'CreativeWork', inLanguage: item.languages,
          name: item.title, url, sameAs: 'https://kantatlas.com/', dateModified: item.verifiedAt,
          alternateName: expect.arrayContaining(['Immanuel Kant']), description: item.summary[locale],
        }),
      }), crumbs(url),
    ]));
  });
});

it('previews Baidu submissions without a token and applies the locale before the limit', () => {
  const preview = (...args: string[]) => execFileSync(process.execPath, ['scripts/push-baidu.mjs', '--dry-run', ...args],
    { encoding: 'utf8', env: { BAIDU_PUSH_TOKEN: '' } }).split('\n').filter((line) => line.startsWith(site));
  const urls = [...dates.keys()];
  expect(preview()).toEqual(urls.filter((url) => !/^\/(en|de|fr|ja)\//.test(new URL(url).pathname)));
  expect(preview('--locale', 'ja', '--limit', '3')).toEqual(urls.filter((url) => url.startsWith(site + '/ja/')).slice(0, 3));
  expect(preview('--locale', 'all')).toEqual(urls);
});

it('does not print a token echoed in a Baidu error response', () => {
  const token = randomUUID() + '"&';
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    globalThis.fetch = async () => Response.json({ error: 401, message: process.env.BAIDU_PUSH_TOKEN });
    await import('./scripts/push-baidu.mjs');
  `], { encoding: 'utf8', env: { BAIDU_PUSH_TOKEN: token } });
  expect(result.status).toBe(1);
  expect(result.stdout).toContain('HTTP');
  expect(result.stdout + result.stderr).not.toContain(token.slice(0, 36));
});

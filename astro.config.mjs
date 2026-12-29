import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { inlineScriptPolicy } from './scripts/inline-script-policy.mjs';
import { subsetHanFonts } from './scripts/subset-han-fonts.mjs';
import { getCatalog } from './src/lib/catalog.ts';
import { stripLocalePrefix } from './src/lib/i18n.ts';

const lastVerified = new Map();
for (const { id, access, verifiedAt, subjects } of getCatalog().items) {
  if (access === 'community-channel' || !verifiedAt) continue;
  lastVerified.set(`/item/${id}/`, verifiedAt);
  for (const path of ['/', ...subjects.map((slug) => `/topic/${slug}/`)]) {
    if (verifiedAt > (lastVerified.get(path) ?? '')) lastVerified.set(path, verifiedAt);
  }
}

export default defineConfig({
  site: 'https://atlas.rinshiu.com',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      filter: (url) => stripLocalePrefix(new URL(url).pathname).basePath !== '/submit/',
      serialize(page) {
        const { basePath } = stripLocalePrefix(new URL(page.url).pathname);
        const lastmod = lastVerified.get(basePath);
        return lastmod ? { ...page, lastmod } : page;
      },
    }),
    subsetHanFonts(),
    inlineScriptPolicy(),
  ],
  // Inlined files would need data: in the content policy.
  vite: { build: { assetsInlineLimit: 0 } },
});

import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { inlineScriptPolicy } from './scripts/inline-script-policy.mjs';
import { subsetHanFonts } from './scripts/subset-han-fonts.mjs';

export default defineConfig({
  site: 'https://atlas.rinshiu.com',
  trailingSlash: 'always',
  integrations: [sitemap(), subsetHanFonts(), inlineScriptPolicy()],
  // Inlined files would need data: in the content policy.
  vite: { build: { assetsInlineLimit: 0 } },
});

import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * Writes the hash of every inline script into the Content-Security-Policy of dist/_headers, in
 * place of `{inline-scripts}`. Nobody has to keep hashes up to date by hand.
 */
export function inlineScriptPolicy() {
  return {
    name: 'inline-script-policy',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const hashes = new Set();
        for (const file of await readdir(root, { recursive: true })) {
          if (!file.endsWith('.html')) continue;
          const html = await readFile(root + file, 'utf8');
          for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
            if (/\bsrc=|application\/(?:ld\+)?json/.test(attributes) || !code) continue;
            hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
          }
        }
        const headers = await readFile(root + '_headers', 'utf8');
        if (!headers.includes('{inline-scripts}')) throw new Error('_headers has no {inline-scripts} slot');
        await writeFile(root + '_headers', headers.replace('{inline-scripts}', [...hashes].sort().join(' ')));
      },
    },
  };
}

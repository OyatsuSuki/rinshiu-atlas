import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const digest = (data) => createHash('sha256').update(data).digest('hex').slice(0, 10);

function inRange(range) {
  const parts = range.split(',').map((part) => {
    const [from, to = from] = part.trim().replace(/^u\+/i, '').split('-');
    return [parseInt(from, 16), parseInt(to, 16)];
  });
  return (code) => parts.some(([from, to]) => code >= from && code <= to);
}

/**
 * Keeps only the Chinese and Japanese characters that the site prints. A long book then needs
 * about a third of the font data. Characters the site never prints fall back to a system face.
 *
 * Files get a new name from their new content, because browsers keep /_astro/ for a year.
 */
export function subsetHanFonts() {
  return {
    name: 'subset-han-fonts',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const assets = path.join(root, '_astro');
        const files = await readdir(assets);
        const pages = (await readdir(root, { recursive: true })).filter((file) => file.endsWith('.html'));
        const html = new Map(await Promise.all(pages.map(async (file) => [file, await readFile(path.join(root, file), 'utf8')])));
        let before = 0;
        let after = 0;

        for (const sheet of files.filter((file) => /^han-(?:sc|jp)\..*\.css$/.test(file))) {
          const users = [...html].filter(([, text]) => text.includes(sheet));
          const codes = [...new Set(users.flatMap(([, text]) => [...new Set(text)]))].map((ch) => ch.codePointAt(0));
          const css = await readFile(path.join(assets, sheet), 'utf8');
          const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
          const kept = await Promise.all(faces.map(async (face) => {
            const source = face.match(/url\(["']?([^)"']+\.woff2)["']?\)/)?.[1];
            const range = face.match(/unicode-range:\s*([^;}]+)/i)?.[1];
            if (!source || !range) throw new Error(`Unexpected font face in ${sheet}`);
            const wanted = codes.filter(inRange(range));
            if (!wanted.length) return '';
            const name = path.basename(source);
            const original = await readFile(path.join(assets, name));
            const small = await subsetFont(original, String.fromCodePoint(...wanted), { targetFormat: 'woff2' });
            before += original.length;
            after += small.length;
            const renamed = `${name.split('.')[0]}.${digest(small)}.woff2`;
            await writeFile(path.join(assets, renamed), small);
            return face.replace(/src:[^;}]+/, `src:url(/_astro/${renamed}) format("woff2")`);
          }));
          const next = kept.join('');
          const renamed = `${sheet.split('.')[0]}.${digest(next)}.css`;
          await writeFile(path.join(assets, renamed), next);
          if (renamed !== sheet) await rm(path.join(assets, sheet));
          for (const [file, text] of users) html.set(file, text.replaceAll(sheet, renamed));
        }
        for (const file of files) if (/^noto-serif-/.test(file)) await rm(path.join(assets, file), { force: true });
        await Promise.all([...html].map(([file, text]) => writeFile(path.join(root, file), text)));
        logger.info(`${Math.round(before / 1024)} KB of Han fonts reduced to ${Math.round(after / 1024)} KB`);
      },
    },
  };
}

// Renders the icons and the link preview picture from the built site. Run after `pnpm build`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  try {
    const file = join('dist', path.endsWith('/') ? `${path}index.html` : path);
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const icon = await readFile('public/favicon.svg', 'utf8');
for (const [name, size] of [['favicon-32x32', 32], ['apple-touch-icon', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
  await page.screenshot({ path: `public/${name}.png` });
}
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.addInitScript(() => localStorage.setItem('rinshiu:sky', 'daylight'));
await page.goto(`${origin}/en/`);
await page.addStyleTag({ content: '.masthead-nav, .masthead-tools, .query, .chart-note { display: none !important } .band { padding-top: 92px !important }' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'public/og-card.png' });
await browser.close();
server.close();

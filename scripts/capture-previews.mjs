import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import YAML from 'yaml';

const require = createRequire('/home/oyatsu/Workspace/rinshiu.com/package.json');
const { chromium } = require('@playwright/test');

const root = process.cwd();
const itemsDir = path.join(root, 'data', 'items');
const outDir = path.join(root, 'public', 'previews');
const manifestPath = path.join(root, 'data', 'previews.json');
const tmpDir = '/tmp/rinshiu-atlas-previews';

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const CHALLENGE_RE =
  /just a moment|checking your browser|attention required|verify you are human|are you a robot|captcha|cloudflare|access denied|403 forbidden|404 not found|enable javascript and cookies|bot protection|ddos-guard|anubis/i;

const files = fs
  .readdirSync(itemsDir)
  .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
  .sort();

const items = files.map((file) => {
  const doc = YAML.parse(fs.readFileSync(path.join(itemsDir, file), 'utf-8'));
  const primary = (doc.links ?? []).find((l) => l.primary === true) ?? doc.links?.[0];
  return { id: doc.id, catalogNo: doc.catalogNo, title: doc.title, url: primary?.url };
});

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const manifest = {};
let captured = 0;
let fallback = 0;

async function captureOne(item) {
  const webpPath = path.join(outDir, `${item.id}.webp`);
  const pngPath = path.join(tmpDir, `${item.id}.png`);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
    locale: 'en-US',
  });
  const page = await context.newPage();

  try {
    const response = await page.goto(item.url, {
      waitUntil: 'domcontentloaded',
      timeout: 18_000,
    });
    const status = response?.status() ?? 0;
    if (status === 0 || status >= 400) {
      manifest[item.id] = { status: 'fallback', reason: `http-${status}` };
      fallback += 1;
      console.log(`FALLBACK [${item.id}] HTTP ${status}`);
      return;
    }

    await page.waitForTimeout(1600);

    const check = await page.evaluate(() => ({
      title: document.title || '',
      text: (document.body?.innerText || '').slice(0, 1200),
      textLen: (document.body?.innerText || '').trim().length,
    }));

    if (CHALLENGE_RE.test(check.title) || CHALLENGE_RE.test(check.text) || check.textLen < 40) {
      manifest[item.id] = { status: 'fallback', reason: 'gated-or-empty' };
      fallback += 1;
      console.log(`FALLBACK [${item.id}] gated/empty (${check.title.slice(0, 40)})`);
      return;
    }

    await page.screenshot({ path: pngPath, fullPage: false });
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        pngPath,
        '-vf',
        'scale=800:500:flags=lanczos',
        '-c:v',
        'libwebp',
        '-quality',
        '82',
        webpPath,
      ],
      { stdio: 'pipe' },
    );
    fs.rmSync(pngPath, { force: true });

    manifest[item.id] = {
      status: 'captured',
      src: `/previews/${item.id}.webp`,
      capturedAt: new Date().toISOString().slice(0, 10),
    };
    captured += 1;
    console.log(`CAPTURED [${item.id}] -> /previews/${item.id}.webp`);
  } catch (err) {
    manifest[item.id] = { status: 'fallback', reason: 'timeout-or-error' };
    fallback += 1;
    console.log(`FALLBACK [${item.id}] error: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
  } finally {
    await context.close();
  }
}

const CONCURRENCY = 5;
for (let i = 0; i < items.length; i += CONCURRENCY) {
  await Promise.all(items.slice(i, i + CONCURRENCY).map(captureOne));
}

await browser.close();
fs.rmSync(tmpDir, { recursive: true, force: true });

const sortedManifest = Object.fromEntries(
  Object.keys(manifest)
    .sort()
    .map((k) => [k, manifest[k]]),
);
fs.writeFileSync(manifestPath, `${JSON.stringify(sortedManifest, null, 2)}\n`, 'utf-8');
console.log(`\nSummary: ${captured} captured, ${fallback} engraved-plate fallback (${items.length} total).`);

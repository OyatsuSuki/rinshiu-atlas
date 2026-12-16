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

const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const onlySet = onlyArg
  ? new Set(
      onlyArg
        .slice('--only='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
  : null;

const CHALLENGE_RE =
  /just a moment|checking your browser|attention required|verify you are human|are you a robot|captcha|cloudflare|access denied|403 forbidden|404 not found|enable javascript and cookies|bot protection|ddos-guard|anubis/i;

const files = fs
  .readdirSync(itemsDir)
  .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
  .sort();

const allItems = files.map((file) => {
  const doc = YAML.parse(fs.readFileSync(path.join(itemsDir, file), 'utf-8'));
  const primary = (doc.links ?? []).find((l) => l.primary === true) ?? doc.links?.[0];
  return { id: doc.id, catalogNo: doc.catalogNo, title: doc.title, url: primary?.url };
});

const items = onlySet ? allItems.filter((item) => onlySet.has(item.id)) : allItems;

const existingManifest =
  onlySet && fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    : {};

const manifest = { ...existingManifest };
let captured = 0;
let fallback = 0;

/**
 * Dismiss common cookie-consent banners/modals (CCM19, Klaro, Usercentrics,
 * OneTrust, Cookiebot, Springer/NDL/DDB banners) so screenshots show the actual
 * scholarly homepage rather than a dimmed legal dialog.
 */
async function dismissCookieOverlays(page) {
  const buttonPatterns = [
    /^ablehnen$/i,
    /^nur erforderliche/i,
    /^alle ablehnen$/i,
    /^reject all/i,
    /^reject optional/i,
    /^decline/i,
    /^only essential/i,
    /^necessary only/i,
    /^alles akzeptieren$/i,
    /^alle cookies akzeptieren$/i,
    /^ich stimme zu$/i,
    /^accept all/i,
    /^同意する$/,
    /^すべて拒否$/,
    /^必須のみ$/,
    /^閉じる$/,
    /^ok$/i,
  ];

  const tryClickInRoot = async (frameOrPage) => {
    try {
      const clicked = await frameOrPage.evaluate((rawPatterns) => {
        const regexes = rawPatterns.map((p) => new RegExp(p.source, p.flags));
        const collectButtons = (rootNode, out = []) => {
          const els = rootNode.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"], .ccm--decline-cookies, .ccm--save-settings, .cc-btn, .cm-btn');
          for (const el of els) out.push(el);
          for (const host of rootNode.querySelectorAll('*')) {
            if (host.shadowRoot) collectButtons(host.shadowRoot, out);
          }
          return out;
        };

        const candidates = collectButtons(document);
        for (const re of regexes) {
          for (const el of candidates) {
            const rect = el.getBoundingClientRect();
            if (rect.width < 12 || rect.height < 12) continue;
            const text = (el.innerText || el.textContent || el.value || '').trim().replace(/\s+/g, ' ');
            if (text && text.length <= 45 && re.test(text)) {
              el.click();
              return text;
            }
          }
        }
        return null;
      }, buttonPatterns.map((r) => ({ source: r.source, flags: r.flags })));
      return clicked;
    } catch {
      return null;
    }
  };

  for (let pass = 0; pass < 2; pass++) {
    let clicked = await tryClickInRoot(page);
    if (!clicked) {
      for (const frame of page.frames()) {
        if (frame === page.mainFrame()) continue;
        clicked = await tryClickInRoot(frame);
        if (clicked) break;
      }
    }
    if (clicked) {
      await page.waitForTimeout(700);
    } else {
      break;
    }
  }

  // Fallback CSS cleanup for stubborn CMP overlays / backdrops / body scroll locks
  await page.evaluate(() => {
    const cmpSelectors = [
      '.ccm-root',
      '#ccm-widget',
      '.ccm-modal',
      '.ccm-modal-inner',
      '#klaro',
      '.klaro',
      '#usercentrics-root',
      '#onetrust-consent-sdk',
      '#CybotCookiebotDialog',
      '#CybotCookiebotDialogBodyUnderlay',
      '.cc-window',
      '.cc-banner',
      '.cc-dialog',
      '.cookie-banner',
      '.cookie-modal',
      '.cookie-notice',
      '.cookie-consent',
      '.cookie-overlay',
      '#cookie-banner',
      '#cookie-notice',
      '#cookie-consent',
      '#cookieConsent',
      '[data-cc-banner]',
      '[class*="cookie-banner"]',
      '[class*="cookieBanner"]',
      '[class*="CookieBanner"]',
      '[class*="consent-banner"]',
      '[id*="cookie-consent"]',
      '[id*="cookieBanner"]',
      '[aria-label*="cookie" i]',
      '[aria-label*="consent" i]',
      'ddb-cookie-banner',
    ];

    for (const sel of cmpSelectors) {
      for (const el of document.querySelectorAll(sel)) {
        el.remove();
      }
    }

    // Remove fixed/sticky full-screen backdrops or modal overlays mentioning cookies/consent
    for (const el of Array.from(document.querySelectorAll('div, section, aside, dialog'))) {
      const style = getComputedStyle(el);
      if (style.position !== 'fixed' && style.position !== 'sticky') continue;
      const z = Number.parseInt(style.zIndex || '0', 10);
      if (Number.isNaN(z) || z < 20) continue;
      const text = (el.innerText || '').trim();
      const looksLikeCookie =
        /cookie|クッキー|datenschutz|privacy|consent|einwilligung|technologien/i.test(text) &&
        text.length < 1800;
      const rect = el.getBoundingClientRect();
      const isBackdrop =
        text.length === 0 &&
        rect.width >= window.innerWidth * 0.85 &&
        rect.height >= window.innerHeight * 0.85 &&
        style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        style.backgroundColor !== 'transparent';
      if (looksLikeCookie || isBackdrop) {
        el.remove();
      }
    }

    // Restore body/html visibility and scroll state
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    document.body.style.filter = '';
    document.body.classList.remove('ccm-blocked', 'modal-open', 'no-scroll');
  });

  await page.waitForTimeout(350);
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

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
      timeout: 22_000,
    });
    const status = response?.status() ?? 0;
    if (status === 0 || status >= 400) {
      manifest[item.id] = { status: 'fallback', reason: `http-${status}` };
      fallback += 1;
      console.log(`FALLBACK [${item.id}] HTTP ${status}`);
      return;
    }

    await page.waitForTimeout(2000);
    await dismissCookieOverlays(page);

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
console.log(`\nSummary: ${captured} captured, ${fallback} fallback (${items.length} processed).`);

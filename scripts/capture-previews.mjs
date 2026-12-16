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
const cdpArg = process.argv.find((arg) => arg.startsWith('--cdp='));
const cdpUrl = cdpArg ? cdpArg.slice('--cdp='.length).trim() : null;
const reuseOpenTab = process.argv.includes('--reuse-open-tab');

const CHALLENGE_RE =
  /just a moment|请稍候|checking your browser|attention required|verify you are human|are you a robot|client challenge|captcha|cloudflare|access denied|403 forbidden|404 not found|enable javascript and cookies|bot protection|ddos-guard|anubis|web page blocked/i;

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
  // Only trigger explicit rejection / essential-only / close actions strictly inside
  // recognized cookie-consent containers so unrelated dialogs or opt-in actions are never clicked.
  const rejectOrClosePatterns = [
    /^ablehnen$/i,
    /^alle ablehnen$/i,
    /^nur erforderliche/i,
    /^reject all/i,
    /^reject optional/i,
    /^decline/i,
    /^only essential/i,
    /^necessary only/i,
    /^すべて拒否$/,
    /^必須のみ$/,
    /^閉じる$/,
  ];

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
    'ddb-cookie-banner',
  ];

  const cmpBackdropSelectors = [
    '#CybotCookiebotDialogBodyUnderlay',
    '.ccm-backdrop',
    '.ccm-overlay',
    '.cookie-modal-backdrop',
    '.onetrust-pc-dark-filter',
    '#onetrust-pc-sdk',
  ];

  const tryClickInRoot = async (frameOrPage) => {
    try {
      return await frameOrPage.evaluate(
        ({ rawPatterns, selectors }) => {
          const regexes = rawPatterns.map((p) => new RegExp(p.source, p.flags));
          const cookieOnlyRe = /\bcookies?\b|クッキー/i;
          const containers = new Set();

          const findContainers = (rootNode) => {
            for (const sel of selectors) {
              for (const el of rootNode.querySelectorAll(sel)) containers.add(el);
            }
            for (const el of rootNode.querySelectorAll('dialog, [role="dialog"], [role="alertdialog"]')) {
              const text = (el.innerText || '').trim();
              if (text.length > 0 && text.length < 1800 && cookieOnlyRe.test(text)) {
                containers.add(el);
              }
            }
            for (const host of rootNode.querySelectorAll('*')) {
              if (host.shadowRoot) findContainers(host.shadowRoot);
            }
          };

          const collectButtons = (rootNode, out = []) => {
            for (const el of rootNode.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"], .ccm--decline-cookies, .ccm--save-settings, .cc-btn, .cm-btn')) {
              out.push(el);
            }
            for (const host of rootNode.querySelectorAll('*')) {
              if (host.shadowRoot) collectButtons(host.shadowRoot, out);
            }
            return out;
          };

          findContainers(document);
          const candidates = [];
          for (const container of containers) {
            collectButtons(container, candidates);
            if (container.shadowRoot) collectButtons(container.shadowRoot, candidates);
          }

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
        },
        {
          rawPatterns: rejectOrClosePatterns.map((r) => ({ source: r.source, flags: r.flags })),
          selectors: cmpSelectors,
        },
      );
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

  // Fallback CSS cleanup strictly scoped to identified CMP containers, explicit cookie dialogs,
  // and their directly associated backdrops (never removing generic nav/header/sticky page bars).
  await page.evaluate(
    ({ selectors, backdropSelectors }) => {
      const cookieOnlyRe = /\bcookies?\b|クッキー/i;
      const backdropHintRe = /backdrop|overlay|underlay|dimmer|mask|modal/i;
      const removedParents = new Set();
      let removedAny = false;

      const removeAssociatedBackdrop = (el) => {
        for (const sibling of [el.previousElementSibling, el.nextElementSibling]) {
          if (!sibling) continue;
          const meta = `${sibling.id} ${typeof sibling.className === 'string' ? sibling.className : ''}`;
          const textLen = (sibling.innerText || '').trim().length;
          if (textLen === 0 && backdropHintRe.test(meta)) {
            sibling.remove();
          }
        }
      };

      const knownCmpRootRe =
        /^(onetrust-consent-sdk|CybotCookiebotDialog|usercentrics-root|klaro|ccm-widget)$/i;
      const isConsentContainer = (el) => {
        if (!(el instanceof Element)) return false;
        const tag = el.tagName;
        if (['A', 'BUTTON', 'NAV', 'HEADER', 'FOOTER', 'MAIN', 'ARTICLE', 'BODY', 'HTML'].includes(tag)) {
          return false;
        }
        if (tag === 'DDB-COOKIE-BANNER' || knownCmpRootRe.test(el.id)) return true;
        const role = (el.getAttribute('role') || '').toLowerCase();
        const style = getComputedStyle(el);
        const isOverlay =
          tag === 'DIALOG' ||
          role === 'dialog' ||
          role === 'alertdialog' ||
          style.position === 'fixed' ||
          style.position === 'sticky';
        if (!isOverlay) return false;
        const text = (el.innerText || '').trim();
        return text.length === 0 || (text.length < 1800 && cookieOnlyRe.test(text));
      };

      for (const sel of selectors) {
        for (const el of document.querySelectorAll(sel)) {
          if (!isConsentContainer(el)) continue;
          removeAssociatedBackdrop(el);
          if (el.parentElement) removedParents.add(el.parentElement);
          el.remove();
          removedAny = true;
        }
      }

      for (const el of Array.from(document.querySelectorAll('dialog, [role="dialog"], [role="alertdialog"]'))) {
        const text = (el.innerText || '').trim();
        if (text.length > 0 && text.length < 1800 && cookieOnlyRe.test(text)) {
          removeAssociatedBackdrop(el);
          if (el.parentElement) removedParents.add(el.parentElement);
          el.remove();
          removedAny = true;
        }
      }

      for (const sel of backdropSelectors) {
        for (const el of document.querySelectorAll(sel)) {
          el.remove();
          removedAny = true;
        }
      }

      for (const parent of removedParents) {
        if (!parent || parent === document.body || parent === document.documentElement) continue;
        const meta = `${parent.id} ${typeof parent.className === 'string' ? parent.className : ''}`;
        if ((parent.innerText || '').trim().length === 0 && backdropHintRe.test(meta)) {
          parent.remove();
        }
      }

      if (removedAny) {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        document.body.style.filter = '';
        document.body.classList.remove('ccm-blocked', 'modal-open', 'no-scroll');
      }
    },
    { selectors: cmpSelectors, backdropSelectors: cmpBackdropSelectors },
  );

  await page.waitForTimeout(350);
}

const browser = cdpUrl
  ? await chromium.connectOverCDP(cdpUrl)
  : await chromium.launch({
      executablePath: '/usr/bin/google-chrome-stable',
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

function normalizeTargetUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.origin}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '';
  }
}

async function captureOne(item) {
  const webpPath = path.join(outDir, `${item.id}.webp`);
  const pngPath = path.join(tmpDir, `${item.id}.png`);
  let context = null;
  let page = null;
  let reusedTab = false;
  let ownsContext = false;

  if (cdpUrl && reuseOpenTab) {
    const targetKey = normalizeTargetUrl(item.url);
    const openPages = browser.contexts().flatMap((c) => c.pages());
    page = openPages.find((p) => targetKey && normalizeTargetUrl(p.url()) === targetKey) ?? null;
    if (page) {
      reusedTab = true;
      await page.bringToFront().catch(() => {});
      await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
    }
  }

  if (!page) {
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      ignoreHTTPSErrors: true,
      locale: 'en-US',
    });
    ownsContext = true;
    page = await context.newPage();
  }

  try {
    if (!reusedTab) {
      const response = await page.goto(item.url, {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
      });
      const status = response?.status() ?? 0;
      if (status >= 400) {
        manifest[item.id] = { status: 'fallback', reason: `http-${status}` };
        fallback += 1;
        console.log(`FALLBACK [${item.id}] HTTP ${status}`);
        return;
      }

      // Wait for normal page/SPA hydration (never bypassing challenges; check for challenges immediately after load)
      await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
      await page.waitForTimeout(2200);
    }

    const readPageSummary = () =>
      page.evaluate(() => {
        const isVisible = (el) => {
          if (!(el instanceof Element)) return false;
          const tag = el.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return false;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 || rect.height > 0;
        };
        const collectRendered = (root) => {
          if (!root) return '';
          let out = root instanceof HTMLElement ? root.innerText || '' : '';
          const walkShadow = (scope) => {
            for (const el of scope.querySelectorAll('*')) {
              if (!el.shadowRoot || !isVisible(el)) continue;
              for (const child of el.shadowRoot.children) {
                if (child instanceof HTMLElement && isVisible(child)) {
                  out += ' ' + (child.innerText || '');
                }
              }
              walkShadow(el.shadowRoot);
            }
          };
          walkShadow(root);
          return out.replace(/\s+/g, ' ').trim();
        };
        const raw = collectRendered(document.body || document.documentElement);
        return {
          title: document.title || '',
          text: raw.slice(0, 1400),
          textLen: raw.length,
        };
      });

    let check = await readPageSummary();
    if (CHALLENGE_RE.test(check.title) || CHALLENGE_RE.test(check.text)) {
      manifest[item.id] = { status: 'fallback', reason: 'gated-or-empty' };
      fallback += 1;
      console.log(`FALLBACK [${item.id}] gated (${check.title.slice(0, 40)})`);
      return;
    }

    // If a legitimate scholarly web app (e.g. BoxView) is still initializing its UI, allow one brief hydration wait
    if (!reusedTab && /is loading|initializing components/i.test(check.text)) {
      await page.waitForTimeout(5500);
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    }

    // Restrict cookie-overlay clicks and DOM mutations strictly to isolated
    // contexts owned by this capture script — never mutate a reused user tab.
    if (!reusedTab) {
      await dismissCookieOverlays(page);
      check = await readPageSummary();
    }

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
        'scale=800:500:flags=lanczos:force_original_aspect_ratio=increase,crop=800:500:0:0',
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
    console.log(`CAPTURED [${item.id}]${reusedTab ? ' (reused CDP tab)' : ''} -> /previews/${item.id}.webp`);
  } catch (err) {
    manifest[item.id] = { status: 'fallback', reason: 'timeout-or-error' };
    fallback += 1;
    console.log(`FALLBACK [${item.id}] error: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
  } finally {
    if (ownsContext && context) await context.close();
    else if (!reusedTab && page) await page.close();
  }
}

const CONCURRENCY = cdpUrl ? 1 : 5;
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

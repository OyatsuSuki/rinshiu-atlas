// Run after pnpm build. As in check-resonance.mjs, Playwright may live on NODE_PATH.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = '/tmp/atlas-v8-shots';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

async function serve() {
  await readFile(dist + 'index.html');
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = resolve(dist, '.' + path, path.endsWith('/') ? 'index.html' : '');
      if (!file.startsWith(dist)) throw Error();
      const content = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  return server;
}

await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: true,
});
const errors = [];
const screenshot = (page, name, options) =>
  page.screenshot({ path: shots + '/v8-' + name + '.png', scale: 'css', ...options });
const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const labels = {
  zh: '在线观测',
  en: 'online now',
  de: 'gerade online',
  fr: 'en ligne',
  ja: 'オンライン閲覧中',
};
let base;

// This observer runs before any application scripts. Check actual painted frames,
// including both sides of a swap, without adding test hooks to the shipped app.
function observe() {
  localStorage.setItem('rinshiu:sky', 'midnight');
  const audit = {
    entrances: 0,
    loads: 0,
    themes: 0,
    copies: [],
    trips: [],
    waves: [],
    faults: [],
    widgets: 0,
    removals: 0,
    frames: 0,
  };
  window.audit = audit;
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (value) => audit.copies.push(value) },
  });
  document.addEventListener('animationstart', (event) => {
    if (event.animationName === 'observatory-arrive' && event.target.matches('.stage-copy'))
      audit.entrances++;
  });
  window.addEventListener('atlas:sky', () => audit.themes++);
  const seen = new WeakSet();
  let trip;
  function inspect() {
    const root = document.documentElement;
    const { sky, skyMode, theme } = root.dataset;
    if (trip && (sky !== trip.sky || skyMode !== trip.mode || theme !== trip.sky))
      audit.faults.push('phase changed');
    if (window.initialSkyCanvas !== document.querySelector('.sky-chart'))
      audit.faults.push('sky replaced');
    if (window.seal !== document.querySelector('.conjuration-seal')) audit.faults.push('seal replaced');
    if (root.scrollWidth > innerWidth) audit.faults.push('overflow at ' + location.pathname);
    if (trip && seal.dataset.state !== 'idle') {
      const opacity = Number(getComputedStyle(seal).opacity);
      trip.light = Math.max(trip.light, opacity);
      if (seal.dataset.state === 'exit') trip.exit = seal.dataset.route;
      if (seal.dataset.state === 'enter') {
        trip.enter = seal.dataset.route;
        trip.speed = Math.max(trip.speed, window.pole?.angularVelocity || 0);
      }
    }
    for (const wave of window.pole?.waves || []) {
      if (!seen.has(wave)) audit.waves.push(wave.intensity);
      seen.add(wave);
    }
    audit.frames++;
    requestAnimationFrame(inspect);
  }
  document.addEventListener('astro:page-load', () => {
    if (audit.loads++ === 0) {
      window.initialSkyCanvas = document.querySelector('.sky-chart');
      window.seal = document.querySelector('.conjuration-seal');
      requestAnimationFrame(inspect);
    }
  });
  document.addEventListener('astro:before-preparation', () => {
    const { sky, skyMode } = document.documentElement.dataset;
    trip = { sky, mode: skyMode, start: performance.now(), light: 0, speed: 0 };
    audit.trips.push(trip);
  });
  document.addEventListener('astro:after-swap', () => {
    trip.swap = performance.now();
    trip.path = location.pathname;
    trip.phase = document.documentElement.dataset.sky;
  });
  window.finishTrip = () => {
    trip = undefined;
  };
  document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('astro:before-swap', ({ newDocument }) => {
      const { sky, theme, skyMode } = newDocument.documentElement.dataset;
      if (sky !== trip.sky || theme !== trip.sky || skyMode !== trip.mode)
        audit.faults.push('unprepared theme');
    });
  });
}

async function open(viewport, { reduced = false, path = '/', scale = 1, staticOnly = false } = {}) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: scale,
    hasTouch: viewport.width < 600,
    isMobile: viewport.width < 600,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  page.setDefaultTimeout(6500);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const metrics = { sockets: 0, open: 0, core: 0, scripts: 0 };
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/data/sky/core.json') metrics.core++;
  });
  await page.addInitScript(observe);
  await page.route('https://challenges.cloudflare.com/turnstile/**', (route) => {
    metrics.scripts++;
    return route.fulfill({
      contentType: 'application/javascript',
      body: `window.turnstile = {
        render(selector) {
          document.querySelector(selector).dataset.rendered = '1';
          return String(++audit.widgets);
        },
        remove(id) { if (id !== String(++audit.removals)) throw Error('wrong widget'); },
      };`,
    });
  });
  if (!staticOnly) {
    await page.route('**/api/config', (route) =>
      route.fulfill({ json: { submissionsEnabled: true, turnstileSiteKey: 'local-test' } }),
    );
    await page.route('**/api/presence', (route) => route.fulfill({ json: { ok: true, online: 2 } }));
  }
  await page.routeWebSocket('**/api/presence', (socket) => {
    metrics.sockets++;
    metrics.open++;
    socket.onClose(() => metrics.open--);
    socket.onMessage((message) => {
      if (message === 'ping') socket.send('pong');
    });
    metrics.drop = () => socket.close({ code: 1012, reason: 'service restart' });
    metrics.send = (online) => socket.send(JSON.stringify({ ok: true, online }));
    metrics.send(3);
  });
  await page.goto(new URL(path, base).href);
  await ready(page);
  if (!staticOnly) {
    await badge(page, 3);
    metrics.send(7);
    await badge(page, 7);
  }
  return { page, metrics };
}

async function ready(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () =>
      window.initialSkyCanvas?.dataset.mounted &&
      !initialSkyCanvas.previousElementSibling &&
      window.audit.frames > 0,
  );
  await page.evaluate(async () => {
    const chunk = performance
      .getEntriesByType('resource')
      .find((r) => r.name.includes('/celestial-resonance.'));
    window.pole = Object.values(await import(chunk.name)).find((v) => v?.angularVelocity !== undefined);
    if (!window.pole) throw Error('shared rendering state missing');
  });
}

async function badge(page, n) {
  const value = String(n).padStart(2, '0');
  await page.waitForFunction(
    (value) =>
      [...document.querySelectorAll('[data-presence-slot]')].every(
        (s) => !s.hidden && s.querySelector('b').textContent === value,
      ),
    value,
  );
  const locale = await page.locator('html').getAttribute('lang');
  const slots = page.locator('[data-presence-slot]');
  const total = (await page.locator('.mast').count()) + 1;
  assert.equal(await slots.count(), total);
  assert.equal(await page.locator('footer [data-presence-count]').textContent(), value);
  const rendered = await slots.allInnerTexts();
  assert.deepEqual(
    rendered.map((text) => text.trim().replace(/\s+/g, ' ')),
    Array(total).fill(`${value} ${labels[locale]}`),
  );
  for (const slot of await slots.all()) {
    assert(await slot.isVisible());
    assert.equal(await slot.locator('.presence-beacon[aria-hidden=true]').count(), 1);
  }
}

async function geometry(page, capture = false) {
  const brand = page.locator('.brand');
  await brand.hover();
  await brand.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const result = await brand.evaluate((el) => {
    const svg = el.querySelector('svg');
    const ring = svg.querySelector('.polaris-ring');
    const star = svg.querySelector(':scope > path');
    const core = svg.querySelector(':scope > circle[fill="#fff9e6"]');
    const rect = svg.getBoundingClientRect();
    const { a, b } = new DOMMatrix(getComputedStyle(ring).transform);
    const parts = [ring, star, core].map((node) => {
      const box = node.getBoundingClientRect();
      return {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        inside:
          box.left >= rect.left &&
          box.top >= rect.top &&
          box.right <= rect.right &&
          box.bottom <= rect.bottom,
      };
    });
    return {
      parts,
      angle: (Math.atan2(b, a) * 180) / Math.PI,
      scale: new DOMMatrix(getComputedStyle(star).transform).a,
    };
  });
  assert(Math.abs(result.angle - 45) < 0.01 && Math.abs(result.scale - 1.12) < 0.001);
  for (const part of result.parts) {
    assert(part.inside, 'clipped brand ' + JSON.stringify(result));
    for (const other of result.parts) assert(Math.hypot(part.x - other.x, part.y - other.y) < 0.5);
  }
  if (capture) {
    const { x, y, width, height } = await brand.boundingBox();
    await screenshot(page, 'brand-hover', {
      scale: 'device',
      clip: { x: x - 12, y: y - 8, width: width + 24, height: height + 16 },
    });
    console.log('Brand at 45° / 1.12×', result.parts);
  }
  await page.mouse.move(1, 1);
}

async function listeners(page) {
  const cdp = await page.context().newCDPSession(page);
  const counts = {};
  for (const expression of ['document', 'window']) {
    const { result } = await cdp.send('Runtime.evaluate', { expression });
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', {
      objectId: result.objectId,
    });
    for (const { type } of listeners) {
      if (
        [
          'change',
          'storage',
          'click',
          'focusin',
          'keydown',
          'visibilitychange',
          'atlas:sky',
          'atlas:search',
        ].includes(type)
      ) {
        const key = expression + '.' + type;
        counts[key] = (counts[key] || 0) + 1;
      }
    }
  }
  await cdp.detach();
  return counts;
}

async function idle(page) {
  await page.waitForFunction(() => window.seal.dataset.state === 'idle');
  const state = await page.evaluate(() => {
    const main = getComputedStyle(document.querySelector('main'));
    const overlay = getComputedStyle(seal);
    return {
      visible: main.opacity === '1' && main.pointerEvents !== 'none',
      hidden: overlay.opacity === '0' && overlay.pointerEvents === 'none',
      sameSky: initialSkyCanvas === document.querySelector('.sky-chart'),
      sameSeal: seal === document.querySelector('.conjuration-seal'),
      faults: [...new Set(audit.faults)],
    };
  });
  assert.deepEqual(state, { visible: true, hidden: true, sameSky: true, sameSeal: true, faults: [] });
}

async function navigate(page, selector, path, kind, capture = '') {
  const before = await page.evaluate(() => ({
    loads: audit.loads,
    trips: audit.trips.length,
    waves: audit.waves.length,
  }));
  // Hold only the document response while photographing the real lock frame.
  // The page, canvas, clock, and all animation styles remain untouched.
  let release;
  if (capture) {
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**' + path, async (r) => {
      await gate;
      await r.continue();
    });
  }
  try {
    await page.locator(selector).click();
    if (capture) {
      await page.waitForFunction(
        () =>
          seal.dataset.state === 'exit' &&
          +getComputedStyle(seal).opacity > 0.99 &&
          +getComputedStyle(document.querySelector('main')).opacity < 0.01,
      );
      const error = await page.locator('.conjuration-seal svg').evaluate((svg) => {
        const r = svg.getBoundingClientRect();
        return Math.hypot(r.x + (r.width - innerWidth) / 2, r.y + (r.height - innerHeight) / 2);
      });
      assert(error < 0.5);
      await screenshot(page, 'transition-seal-' + capture);
    }
  } finally {
    release?.();
    if (release) await page.unroute('**' + path);
  }
  await page.waitForFunction(({ path, loads }) => location.pathname === path && audit.loads > loads, {
    path,
    loads: before.loads,
  });
  await idle(page);
  await badge(page, 7);
  const audit = await page.evaluate(() => {
    finishTrip();
    return window.audit;
  });
  assert.equal(audit.loads, before.loads + 1);
  assert.equal(audit.trips.length, before.trips + 1);
  const trip = audit.trips.at(-1);
  assert.equal(trip.path, path);
  assert.equal(trip.phase, trip.sky);
  if (kind === 'reduced') {
    assert.equal(trip.light, 0);
    assert.equal(audit.waves.length, before.waves);
  } else {
    assert.equal(trip.exit, kind);
    assert.equal(trip.enter, kind);
    assert(trip.light > 0.2);
    assert(
      audit.waves
        .slice(before.waves)
        .includes({ dial: 0.72, record: 0.58, locale: 0.32, chamber: 0.44 }[kind]),
    );
    if (kind === 'dial') assert(trip.speed > 0.6, 'missing momentum handoff');
  }
  console.log(path, kind, 'swap at', Math.round(trip.swap - trip.start) + 'ms', capture && '(photo)');
}

async function shelf(page) {
  const selector = '[data-ids~="kant-atlas"] .shelf-toggle';
  const toggle = page.locator(selector);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.evaluate((button) => {
    window.changes = 0;
    new MutationObserver((events) => {
      window.changes += events.length;
    }).observe(button, { attributes: true, attributeFilter: ['aria-expanded'] });
  });
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.evaluate(() => window.changes), 1);
  await page.locator('.atlas-entry-title a[href="/item/kant-atlas/"]').waitFor();
}

async function copy(page) {
  const button = page.locator('[data-copy=""]');
  const before = await page.evaluate(() => audit.copies.length);
  await button.click();
  await page.waitForSelector('[data-copy=""][data-copied]');
  assert.deepEqual(await page.evaluate((n) => audit.copies.slice(n), before), [page.url()]);
}

async function phase(page, name) {
  const before = await page.evaluate(() => audit.themes);
  await page.locator('#sky-menu summary').click();
  // Let the disclosure finish moving before targeting a label. Otherwise
  // Playwright retries the click with scroll-into-view at the top edge.
  await page
    .locator('#sky-menu fieldset')
    .evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)));
  await page.locator('#sky-menu label:has(input[value="' + name + '"])').click();
  await page.waitForSelector('#sky-menu:not([open])');
  assert.equal(await page.evaluate(() => audit.themes), before + 1);
  assert.equal(await page.locator('html').getAttribute('data-sky'), name);
  assert(await page.locator('#sky-menu :checked').evaluate((el, n) => el.value === n, name));
  await page.mouse.move(1, 1);
}

async function still(page) {
  await page.waitForFunction(
    () => !document.querySelector('.observatory-entrance') && !pole.waves.length,
  );
  await page.evaluate(() => document.fonts.ready);
}

const kant = '.atlas-entry-title a[href="/item/kant-atlas/"]';
async function journey(viewport) {
  const { page, metrics } = await open(viewport);
  const wide = viewport.width === desktop.width;
  console.log('Journey', viewport);
  await page.waitForFunction(() => audit.waves.length > 0);
  await still(page);
  assert.deepEqual(
    await page.evaluate(() => [sessionStorage.getItem('atlas:entered'), audit.entrances, audit.waves]),
    ['1', 1, [0.62]],
  );
  const original = await listeners(page);
  await screenshot(page, wide ? 'hero-presence-midnight' : 'mobile-presence-midnight');
  if (wide) await geometry(page);
  await shelf(page);
  await navigate(page, kant, '/item/kant-atlas/', 'record', wide ? 'midnight' : '');
  if (wide) {
    await page.mouse.move(1, 1);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.evaluate(() =>
      Promise.all([...document.images].filter((img) => img.currentSrc).map((img) => img.decode())),
    );
    await still(page);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    assert(
      await page
        .locator('footer [data-presence-slot]')
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    );
    await screenshot(page, 'detail-footer-presence');
  }
  await copy(page);
  await navigate(page, '.brand', '/', 'dial');

  // The homepage tags filter locally. The topic link lives on a record.
  await page.locator('#query').fill('WebDeleuze');
  await page.locator('#query').press('Enter');
  await navigate(page, '.atlas-entry-title a[href="/item/webdeleuze/"]', '/item/webdeleuze/', 'record');
  await copy(page);
  await navigate(page, '.atlas-record-meta a[href="/topic/deleuze/"]', '/topic/deleuze/', 'dial');
  await navigate(page, 'nav a[href="/about/"]', '/about/', 'chamber');
  await navigate(page, 'nav a[href="/submit/"]', '/submit/', 'chamber');
  await page.waitForSelector('#challenge[data-rendered]', { state: 'attached' });
  await page.locator('#languages summary').click();
  await navigate(page, '#languages a[lang=en]', '/en/submit/', 'locale');
  await page.waitForSelector('#challenge[data-rendered]', { state: 'attached' });
  await navigate(page, '.brand', '/en/', 'dial');
  await page.locator('#languages summary').click();
  await navigate(page, '#languages a[lang=zh]', '/', 'locale');
  assert.equal(metrics.scripts, 1);
  assert.deepEqual(
    await page.evaluate(() => [audit.widgets, audit.removals, audit.entrances]),
    [2, 2, 1],
  );
  assert.deepEqual(await listeners(page), original);
  assert.deepEqual([metrics.sockets, metrics.open, metrics.core], [1, 1, 1]);
  console.log('One socket, one sky request, menu/listener totals unchanged, Turnstile reused');

  await phase(page, 'daylight');
  await still(page);
  if (wide) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForFunction(
      () => scrollY === 0 && document.querySelector('header').getBoundingClientRect().top === 0,
    );
    await screenshot(page, 'hero-presence-daylight');
  }
  await shelf(page);
  await navigate(page, kant, '/item/kant-atlas/', 'record', wide ? 'daylight' : '');
  await copy(page);
  await navigate(page, '.brand', '/', 'dial');
  assert.deepEqual([metrics.sockets, metrics.open, metrics.core], [1, 1, 1]);
  await page.reload();
  await ready(page);
  await badge(page, 3);
  await page.waitForTimeout(700);
  assert.deepEqual(
    await page.evaluate(() => [sessionStorage.getItem('atlas:entered'), audit.entrances, audit.waves]),
    ['1', 0, []],
  );
  await idle(page);
  await page.close();
}

async function interruptions() {
  const { page, metrics } = await open(desktop, { path: '/item/kant-atlas/' });
  await navigate(page, '.brand', '/', 'dial');
  // Starting on a record must still prepare the sky's alignment painter.
  const { x, y } = await page.evaluate(() => ({ x: pole.originX, y: pole.originY }));
  for (let i = 0; i < 6; i++) await page.mouse.click(x, y);
  await page.waitForFunction(
    () => pole.awakening > 0.3 && document.querySelector('.astrolabe.aligned'),
  );
  // A preparation overtaken by a second link must never land or clean up its successor.
  await page.evaluate(() => {
    document.querySelector('nav a[href="/submit/"]').click();
    document.querySelector('nav a[href="/about/"]').click();
  });
  await page.waitForFunction(() => location.pathname === '/about/' && audit.loads === 3);
  await idle(page);
  await page.evaluate(() => finishTrip());
  await phase(page, 'twilight');
  await navigate(page, '.brand', '/', 'dial');
  await phase(page, 'dawn');
  await navigate(page, 'nav a[href="/about/"]', '/about/', 'chamber');
  assert.equal(await page.evaluate(() => audit.entrances), 0);
  assert.deepEqual([metrics.sockets, metrics.open, metrics.core], [1, 1, 1]);
  const dropped = Date.now();
  await metrics.drop();
  await page.waitForSelector('footer [data-presence-slot][hidden]', { state: 'attached' });
  await badge(page, 3);
  assert(Date.now() - dropped >= 1900);
  assert.equal(metrics.sockets, 2);
  console.log('Interrupted navigation, record-first alignment and delayed reconnect passed');
  await page.close();
}

async function smallScreens() {
  for (const width of [360, 390, 1232, 1280, 1440]) {
    const height = { 360: 740, 390: 844, 1232: 800, 1280: 800, 1440: 900 }[width];
    const { page, metrics } = await open({ width, height }, { reduced: true });
    for (const lang of ['zh', 'en', 'de', 'fr', 'ja']) {
      if (lang !== 'zh') {
        await page.locator('#languages summary').click();
        await navigate(page, '#languages a[lang=' + lang + ']', '/' + lang + '/', 'reduced');
      }
      assert.equal(await page.evaluate(() => audit.entrances), 0);
      metrics.send(5000);
      await badge(page, 5000);
      const issues = await page.evaluate(() => {
        const problems = [];
        const spans = [...document.querySelectorAll('.census > span')];
        const boxes = spans.map((span) => span.getBoundingClientRect());
        for (const [i, el] of spans.entries()) {
          if (el.scrollWidth > el.clientWidth + 1) problems.push('clipped count ' + i);
          if (
            Math.abs(boxes[i].left - boxes[0].left) < 1 &&
            parseFloat(getComputedStyle(el).borderLeftWidth)
          ) {
            problems.push('stray divider ' + i);
          }
        }
        if (document.getAnimations().some((a) => a.animationName === 'beacon'))
          problems.push('beacon motion');
        return problems;
      });
      assert.deepEqual(issues, [], lang + ' at ' + width + 'px ' + issues.join(', '));
      metrics.send(7);
      await badge(page, 7);
    }
    await idle(page);
    await page.close();
  }
}

try {
  const server = process.argv[2] ? null : await serve();
  try {
    base = process.argv[2] || 'http://127.0.0.1:' + server.address().port + '/';
    const preview = await open(desktop, { scale: 3, staticOnly: true });
    await geometry(preview.page, true);
    await preview.page.locator('nav a[href="/submit/"]').click();
    await preview.page.waitForSelector('#fallback:visible');
    await idle(preview.page);
    assert.equal(preview.metrics.scripts, 0);
    assert.equal(preview.metrics.sockets, 0);
    assert.equal(await preview.page.locator('[data-presence-slot]:visible').count(), 0);
    await preview.page.close();
    await journey(desktop);
    await journey(mobile);
    await interruptions();
    await smallScreens();
    assert.deepEqual(errors, []);
    console.log('V8 checks complete. No console or page errors. Screenshots in', shots);
  } finally {
    server?.close();
  }
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}

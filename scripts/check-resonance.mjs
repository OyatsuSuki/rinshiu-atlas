// Serve the built dist/ locally and run with Playwright available locally or on NODE_PATH:
// node scripts/check-resonance.mjs http://127.0.0.1:4376/
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4376/';
const shots = '/tmp/atlas-v6-shots';
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
});
const errors = [];
const snapshot = (page, name) => page.screenshot({ path: shots + '/' + name + '.png' });
const read = (page) => page.evaluate(() => ({ ...window.pole, ...window.paint }));
const wait = (page, condition, arg) => page.waitForFunction(condition, arg, { timeout: 4500 });

// Observe the real drawing commands on the sky alone. A moving dial with a
// disconnected or stationary chart must fail even if its state looks right.
function watchCanvas() {
  const paint = { frames: 0, comets: 0, edges: 0 };
  window.paint = paint;
  let previousEdges = 0;
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const ctx = context.apply(this, args);
    if (!this.matches('.sky-chart') || !ctx || paint.frames) return ctx;
    const observe = (name, action) => {
      const draw = ctx[name].bind(ctx);
      ctx[name] = (...params) => {
        action(...params);
        return draw(...params);
      };
    };
    observe('clearRect', () => {
      // A tapered trail has two curved edges. Count new ones even when two overlap.
      paint.comets += Math.max(0, paint.edges - previousEdges) / 2;
      previousEdges = paint.edges;
      paint.edges = 0;
      paint.frames++;
      paint.ra = null;
      paint.filaments = paint.planisphere = paint.rings = 0;
      paint.beam = null;
    });
    // The first 0h chart seam gives the actual RA translation, including lag.
    observe('rect', (_x, _y, w, h) => {
      if (w === 1 && h === 1 && paint.ra === null) {
        const m = ctx.getTransform();
        paint.ra = Math.abs(m.a) > Math.abs(m.b) ? m.e : m.f;
      }
    });
    observe('scale', (x, y) => {
      if (x === y && x > 100 && paint.ra !== null) paint.planisphere = x;
    });
    observe('rotate', (angle) => {
      if (paint.ra !== null && angle !== Math.PI / 2) paint.beam = angle;
    });
    observe('quadraticCurveTo', () => {
      const m = ctx.getTransform();
      if (Math.abs(m.e - window.pole?.originX) < 1 && Math.abs(m.f - window.pole?.originY) < 1)
        paint.filaments++;
      else paint.edges++;
    });
    observe('arc', (x, y, r) => {
      if (x || y || r < 20) return;
      const m = ctx.getTransform();
      paint.rings++;
      paint.ringX = m.e;
      paint.ringY = m.f;
    });
    return ctx;
  };
}

async function open(width, height, sky, path = '/', reducedMotion = 'no-preference') {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 600,
    isMobile: width < 600,
    reducedMotion,
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.addInitScript((phase) => localStorage.setItem('rinshiu:sky', phase), sky);
  await page.addInitScript(watchCanvas);
  // A static preview has no Worker. Exercise the submit page in its disabled configuration.
  if (path === '/submit/')
    await page.route('**/api/config', (route) =>
      route.fulfill({ json: { submissionsEnabled: false } }),
    );
  await page.goto(new URL(path, base).href);
  await page.evaluate(() => document.fonts.ready);
  await wait(page, () => window.paint.frames && window.paint.ra !== null);
  assert.equal(await page.locator('html').getAttribute('data-sky'), sky);
  assert.equal(await page.locator('astro-dev-overlay, vite-error-overlay').count(), 0);
  if (await page.locator('.astrolabe-canvas').count()) {
    await page.waitForSelector('.astrolabe.ready');
    // Reuse the exact module loaded by the production page. No test hooks or
    // duplicate simulation in the shipped app, even with minified export names.
    await page.evaluate(async () => {
      const url = performance
        .getEntriesByType('resource')
        .find((e) => e.name.includes('/celestial-resonance.')).name;
      window.pole = Object.values(await import(url)).find((v) => v?.angularVelocity !== undefined);
    });
    await wait(page, () => window.pole.outerRadius > 0);
  }
  return page;
}

async function layout(page) {
  const issues = await page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth) problems.push('horizontal overflow');
    const cards = document.querySelectorAll('[data-view=cards] [data-entry]:not([hidden])');
    if (
      cards.length !== 56 ||
      document.querySelectorAll('.print img').length !== 56 ||
      document.querySelector('.specimen')
    )
      problems.push('expected 56 preview cards');
    for (const el of document.querySelectorAll('.atlas-entry-title a, .stage-copy h1')) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        problems.push('clipped ' + el.textContent.trim());
    }
    for (const el of document.querySelectorAll(
      'button, summary, #query, .astrolabe-canvas, .atlas-entry-title a',
    )) {
      if (el.closest('[inert]')) continue;
      if (innerWidth >= 960 && el.classList.contains('atlas-tag-btn')) continue;
      const box = el.getBoundingClientRect();
      if (box.width && box.height && (box.width < 44 || box.height < 44))
        problems.push(
          'small target ' +
            (el.className || el.id || el.outerHTML.slice(0, 120)) +
            ' ' +
            box.width +
            ' ' +
            box.height,
        );
    }
    return [...new Set(problems)];
  });
  assert.deepEqual(issues, [], page.url() + ' ' + page.viewportSize().width + 'px');
}

async function clicks(page, count) {
  const { originX, originY } = await read(page);
  for (let i = 0; i < count; i++) await page.mouse.click(originX, originY, { delay: 82 });
}

async function spin(page, touch = false) {
  const before = await read(page);
  const cdp = touch && (await page.context().newCDPSession(page));
  for (let i = 0; i <= 62; i++) {
    const a = (i * Math.PI) / 12;
    const x = before.originX + Math.cos(a) * before.outerRadius * 0.77;
    const y = before.originY + Math.sin(a) * before.outerRadius * 0.77;
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x, y, id: 1 }],
      });
    } else {
      await page.mouse.move(x, y);
      if (!i) await page.mouse.down();
    }
    if (i === 16) {
      const live = await read(page);
      assert(live.spin - before.spin > 3 && live.angularVelocity > 1);
      assert(Math.abs(live.ra - before.ra) > 10 && live.chargeLevel > 0 && !live.awakening);
      console.log(
        touch ? 'Touch' : 'Mouse',
        'turn, radians / sky displacement in px',
        (live.spin - before.spin).toFixed(2),
        (live.ra - before.ra).toFixed(1),
      );
    }
  }
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await page.mouse.up();
  await wait(page, () => window.pole.awakening > 0);
  assert.equal(await page.evaluate(() => scrollY), 0);
}

async function peak(page, name) {
  await wait(page, () => {
    const t = window.pole.awakening * 6.5;
    return t > 2.65 && (Math.abs(Math.cos(window.pole.alidadeAngle)) > 0.85 || t > 3.85);
  });
  const live = await read(page);
  assert(live.awakening < 4.6 / 6.5 && live.chargeLevel === 1);
  assert(live.planisphere > page.viewportSize().height && live.filaments >= 6 && live.filaments <= 8);
  assert(Math.abs(live.beam - live.alidadeAngle) < 1e-6);
  const epigraph = page.locator('[data-epigraph]');
  assert.equal(await epigraph.innerText(), 'CONIUNCTIO · AD ASTRA');
  assert.equal(await epigraph.evaluate((el) => getComputedStyle(el).opacity), '1');
  await layout(page);
  await snapshot(page, name);
  console.log(name, live.filaments, 'filaments, beam aligned');
}

async function search() {
  const page = await open(1440, 900, 'midnight');
  await layout(page);
  await page.locator('.print img').evaluateAll((images) =>
    Promise.all(
      images.map((img) => {
        // Offscreen lazy images would otherwise wait for scrolling.
        img.loading = 'eager';
        return img.decode();
      }),
    ),
  );
  const query = page.locator('#query');
  const idle = await read(page);
  await query.focus();
  await wait(page, () => window.pole.tiltX < -0.02);
  await query.pressSequentially('Kant', { delay: 68 });
  await wait(page, () => window.pole.focusRatio < 1 && window.paint.rings > 0);
  const live = await read(page);
  assert(live.angularVelocity > idle.angularVelocity + 0.6 && live.spin - idle.spin > 0.2);
  assert(live.ra - idle.ra > 5 && live.charge > 0 && live.chargeLevel === 0);
  assert.equal(live.focusRatio, (await page.locator('[data-entry]:not([hidden])').count()) / 56);
  assert(
    live.waves.every(
      (w) => w.radius >= live.outerRadius && w.x === live.originX && w.y === live.originY,
    ),
  );
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .querySelector('.atlas-results')
        .getAnimations({ subtree: true })
        .map((a) => a.finished),
    ),
  );
  await snapshot(page, 'search-kant');
  await page.locator('#erase').click();
  await wait(page, () => window.pole.angularVelocity < -0.2 && window.pole.focusRatio === 1);
  const recoil = await read(page);
  await query.blur();
  await wait(
    page,
    () =>
      !window.pole.waves.length &&
      window.pole.charge < 0.02 &&
      Math.abs(window.pole.angularVelocity - 0.063) < 0.01,
  );
  const settled = await read(page);
  assert(settled.spin < recoil.spin);
  console.log(
    'Kant — idle, typing, recoil, settled rad/s',
    [idle, live, recoil, settled].map((s) => s.angularVelocity.toFixed(3)),
    'RA shift',
    (live.ra - idle.ra).toFixed(1),
    'px',
  );
  await page.evaluate(() => scrollTo(0, 525));
  await wait(page, () => window.pole.originY === 0);
  await query.fill('zzzzzzzzzzzz');
  await wait(page, () => !window.pole.focusRatio && window.pole.waves.some((w) => w.y === 0));
  await query.press('Backspace');
  await wait(page, () => window.pole.angularVelocity < 0);
  await page.locator('#erase').click();
  await page.evaluate(() => scrollTo(0, 0));
  const segment = page.locator('.ruler-legend button').first();
  await segment.hover();
  await segment.click();
  await wait(page, () => window.pole.focusRatio < 1 && window.pole.angularVelocity > 0);
  await segment.click();
  await page.locator('#filter-toggle').click();
  await page.locator('#matrix label').first().click();
  await wait(page, () => window.pole.focusRatio < 1);
  await page.locator('#tokens button').last().click();
  await page.locator('#sort-menu summary').click();
  await page.locator('#sort-menu label').nth(1).click();
  for (const mode of ['ledger', 'cards']) await page.locator('[data-mode=' + mode + ']').click();
  assert.equal((await read(page)).chargeLevel, 0);
  await layout(page);
  await page.close();
}

async function awakening() {
  const page = await open(1440, 900, 'midnight');
  await clicks(page, 6);
  await wait(page, () => window.pole.awakening > 0);
  await page.evaluate(() => {
    window.samples = [];
    requestAnimationFrame(function sample(time) {
      window.samples.push(time);
      if (window.pole.awakening) requestAnimationFrame(sample);
    });
  });
  const start = await page.evaluate(() => performance.now() - window.pole.awakening * 6500);
  await wait(page, () => window.pole.waves.some((w) => w.intensity === 1));
  await snapshot(page, 'ignition-midnight');
  await peak(page, 'peak-midnight');
  await wait(page, () => window.pole.awakening === 0);
  const elapsed = (await page.evaluate(() => performance.now())) - start;
  assert(Math.abs(elapsed - 6500) < 300);
  const idle = await read(page);
  assert(!idle.chargeLevel && !idle.planisphere && !idle.filaments && !idle.waves.length);
  assert.equal(idle.comets, 3);
  assert(Math.abs(idle.angularVelocity - 0.063) < 0.01);
  assert.equal(
    await page.locator('[data-epigraph]').evaluate((el) => getComputedStyle(el).opacity),
    '0',
  );
  await clicks(page, 6);
  assert.equal((await read(page)).chargeLevel, 0);
  console.log('Six clicks, returned to idle in', elapsed.toFixed(), 'ms, cooldown held');
  const times = await page.evaluate(() => window.samples);
  const intervals = times
    .slice(1)
    .map((t, i) => t - times[i])
    .sort((a, b) => a - b);
  const rate = (intervals.length * 1000) / (times.at(-1) - times[0]);
  console.log(
    'Frame cadence',
    rate.toFixed(1),
    'Hz, p95',
    intervals[Math.floor(intervals.length * 0.95)].toFixed(1),
    'ms',
  );
  await page.close();

  const desktop = await open(1440, 900, 'daylight');
  await spin(desktop);
  await peak(desktop, 'peak-daylight');
  await desktop.close();
  const mobile = await open(390, 844, 'midnight');
  await spin(mobile, true);
  await peak(mobile, 'peak-mobile');
  await mobile.emulateMedia({ reducedMotion: 'reduce' });
  await wait(mobile, () => !window.pole.awakening && !window.paint.planisphere);
  await mobile.emulateMedia({ reducedMotion: 'no-preference' });
  await wait(mobile, () => window.pole.spin > 0.002);
  await mobile.close();
}

async function reduced() {
  const page = await open(1440, 900, 'daylight', '/', 'reduce');
  const before = await read(page);
  const pixels = () =>
    page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.toDataURL()));
  const original = await pixels();
  await clicks(page, 6);
  await page.locator('#query').fill('Kant');
  await wait(page, () => document.querySelectorAll('[data-entry]:not([hidden])').length < 56);
  const now = await read(page);
  assert.equal(now.frames, before.frames);
  assert(!now.spin && !now.chargeLevel && !now.waves.length && !now.awakening);
  assert(original.length === 2 && original.every((v) => v.length > 1000));
  assert.deepEqual(await pixels(), original);
  await page.evaluate(() => document.querySelector('input[value=twilight]').click());
  await wait(page, (n) => window.paint.frames > n, now.frames);
  assert(!(await read(page)).rings);
  console.log('Reduced motion — static canvases, responsive search and palette');
  await page.close();
}

async function wheel() {
  const page = await open(1280, 800, 'dawn');
  const { originX, originY } = await read(page);
  await page.mouse.move(originX, originY);
  // Ordinary wheel over the Hero Magic Circle must scroll the page freely without trapping.
  await page.mouse.wheel(0, 320);
  await wait(page, () => scrollY > 150);
  await page.evaluate(() => scrollTo(0, 0));
  await wait(page, () => scrollY === 0);
  // Shift + wheel spins the Magic Circle in place and ignites the ritual.
  await page.keyboard.down('Shift');
  for (let i = 0; i < 13; i++) await page.mouse.wheel(0, 120);
  await page.keyboard.up('Shift');
  await wait(page, () => window.pole.awakening > 0);
  assert.equal(await page.evaluate(() => scrollY), 0);
  console.log('Free vertical wheel scroll + Shift-wheel ignition passed');
  await peak(page, 'peak-dawn');
  await page.close();

  const touch = await open(360, 740, 'twilight');
  const center = await read(touch);
  for (let i = 0; i < 6; i++) await touch.touchscreen.tap(center.originX, center.originY);
  await peak(touch, 'peak-twilight');
  await touch.close();
}

async function phases() {
  for (const path of ['/', '/about/', '/submit/', '/item/bonner-kant-korpus/']) {
    const page = await open(1280, 800, 'twilight', path);
    await page.evaluate(() => document.querySelector('input[value=dawn]').click());
    if (path === '/') {
      await wait(page, () => window.pole.charge > 0);
      const early = await read(page);
      assert(!early.rings && !early.waves.length && early.angularVelocity > 0.5);
      await wait(page, () => window.paint.rings > 0);
      const late = await read(page);
      assert.equal(late.ringX, late.originX);
      assert.equal(late.ringY, late.originY);
    } else {
      await wait(page, () => window.paint.rings > 0);
      const { ringX, ringY } = await read(page);
      assert.equal(ringX, 640);
      assert.equal(ringY, 400);
    }
    await page.close();
  }
  console.log('Sky phase — instrument before sky, viewport center on three dial-free routes');
}

async function layouts() {
  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
    [390, 844],
    [360, 740],
  ]) {
    for (const path of ['/', '/de/', '/fr/']) {
      const page = await open(w, h, 'daylight', path, 'reduce');
      await layout(page);
      await page.evaluate(() => document.querySelector('input[value=midnight]').click());
      await wait(page, () => document.documentElement.dataset.sky === 'midnight');
      await layout(page);
      await page.close();
    }
  }
  console.log('24 layouts — 56 cards, no specimens, 44px controls, titles fit and no overflow');
}

try {
  await search();
  await awakening();
  await wheel();
  await reduced();
  await phases();
  await layouts();
  assert.deepEqual(errors, []);
  console.log('No console or page errors');
} finally {
  await browser.close();
}

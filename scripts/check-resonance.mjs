// Serve the built dist/ locally and run with Playwright available locally or on NODE_PATH:
// node scripts/check-resonance.mjs http://127.0.0.1:4376/
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4376/';
const shots = '/tmp/atlas-v7-shots';
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: true,
});
const errors = [];
const snapshot = (page, name, fullPage = false) =>
  page.screenshot({ path: shots + '/v7-' + name + '.png', fullPage });
const read = (page) => page.evaluate(() => ({ ...window.pole, ...window.paint }));
const wait = (page, condition, arg) => page.waitForFunction(condition, arg, { timeout: 4500 });

// Observe the real drawing commands on the sky alone. A moving dial with a
// disconnected or stationary chart must fail even if its state looks right.
function watchCanvas() {
  const paint = { frames: 0, comets: 0, edges: 0, fronts: 0, kicks: 0 };
  const seen = new WeakSet();
  let speed = 0;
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
      if (window.pole) {
        const next = Math.abs(window.pole.angularVelocity - 0.063);
        if (next - speed > 0.2) paint.kicks++;
        speed = next;
        for (const wave of window.pole.waves) {
          if (!seen.has(wave)) paint.fronts++;
          seen.add(wave);
        }
      }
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
  await page.addInitScript((phase) => {
    localStorage.setItem('rinshiu:sky', phase);
    // Measure input from idle. check-v8.mjs separately observes the first-visit wave.
    sessionStorage.setItem('atlas:entered', '1');
  }, sky);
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
    const circle = document.querySelector('.mast .astrolabe')?.getBoundingClientRect();
    if (innerWidth < 700 && circle && Math.abs(circle.left + circle.width / 2 - innerWidth / 2) > 1)
      problems.push('off-center mobile circle');
    for (const el of document.querySelectorAll(
      '.atlas-entry-title a, .stage-copy h1, .shelf-title, .shelf-toggle, .shelf-rail, #matrix, .facet-options, .atlas-facet-option',
    )) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        problems.push('clipped ' + el.textContent.trim());
    }
    for (const el of document.querySelectorAll(
      'button, summary, #query, #narrow, .atlas-facet-option, .astrolabe-canvas, .atlas-entry-title a',
    )) {
      if (el.closest('[inert]')) continue;
      const box = el.getBoundingClientRect();
      if (innerWidth >= 960 && el.classList.contains('atlas-tag-btn')) {
        if (getComputedStyle(el).minHeight !== '24px') problems.push('desktop tag height');
        continue;
      }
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
  assert.deepEqual(
    issues,
    [],
    page.url() + ' ' + page.viewportSize().width + 'px ' + issues.slice(0, 3),
  );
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
  assert(
    live.planisphere > page.viewportSize().height && live.filaments >= 6 && live.filaments <= 8,
  );
  assert(Math.abs(live.beam - live.alidadeAngle) < 1e-6);
  const epigraph = page.locator('[data-epigraph]');
  assert.equal(await epigraph.innerText(), 'CONIUNCTIO · AD ASTRA');
  assert.equal(await epigraph.evaluate((el) => getComputedStyle(el).opacity), '1');
  await layout(page);
  await snapshot(page, name);
  console.log(name, live.filaments, 'filaments, beam aligned');
}

async function shelves() {
  const page = await open(1440, 900, 'midnight');
  const buttons = page.locator('.shelf-toggle');
  const plates = page.locator('.atlas-shelf');
  const first = plates.first();
  const more = first.locator('.show-more');
  const entries = page.locator('[data-entry]');
  const axis = (name) => page.locator('[data-group=' + name + ']');
  const params = () => new URL(page.url()).searchParams;
  const checkGroups = async (name, expected) => {
    assert.equal(await axis(name).getAttribute('aria-pressed'), 'true');
    assert.equal(await buttons.count(), expected);
    assert.equal(await entries.count(), 0);
    assert.equal(await page.locator('.shelf-panel[inert]').count(), expected);
    const counts = (await page.locator('.shelf-count').allTextContents()).map(Number);
    assert.equal(
      counts.reduce((sum, n) => sum + n, 0),
      198,
    );
    assert(Math.min(...counts) >= 8);
    console.log(name, counts);
    await layout(page);
  };
  await checkGroups('kind', 6);
  const spectrum = await page.evaluate(() => {
    const sigils = (selector) =>
      [...document.querySelectorAll(selector)].map((el) => [
        getComputedStyle(el).color,
        el.querySelector('path').getAttribute('d'),
      ]);
    return [sigils('.ruler-legend .ruler-sigil'), sigils('.shelf-toggle .ruler-sigil')];
  });
  assert.equal(spectrum[0].length, 6);
  assert.deepEqual(spectrum[0], spectrum[1]);
  assert.equal(
    await page.evaluate(
      () =>
        performance.getEntriesByType('resource').filter((e) => e.name.includes('/previews/'))
          .length,
    ),
    0,
    'collapsed preview downloads',
  );
  await frameCatalog(page, 'desktop-midnight-shelves');
  await buttons.first().click();
  assert(
    await first
      .locator('.shelf-panel')
      .evaluate((el) =>
        el.getAnimations().some((a) => a.transitionProperty === 'grid-template-rows'),
      ),
  );
  await wait(page, () => window.paint.fronts > 0);
  assert.equal(await entries.count(), 12);
  assert.match(await more.innerText(), /53/);
  await layout(page);
  await page.mouse.move(1, 1);
  await page.evaluate(() => scrollTo(0, 0));
  await settle(page, '#explorer');
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('.print img')].map((img) => {
        img.loading = 'eager';
        return img.decode();
      }),
    ),
  );
  await snapshot(page, 'desktop-midnight-shelf-open', true);
  await more.click();
  assert.equal(await entries.count(), 24);
  assert.match(await more.innerText(), /41/);
  await buttons.nth(1).click();
  assert.equal(await first.locator('[data-entry]').count(), 24);
  assert.equal(await plates.nth(1).locator('[data-entry]').count(), 12);
  await page.locator('#toggle-shelves').click();
  assert.equal(await page.locator('.shelf-toggle[aria-expanded=true]').count(), 6);
  await page.locator('#toggle-shelves').click();
  await wait(page, () => !document.querySelector('[data-entry]'));
  await axis('subject').click();
  await checkGroups('subject', 8);
  assert.equal(params().get('group'), 'subject');
  await frameCatalog(page, 'desktop-subject-groups', '#explorer');
  await axis('language').click();
  await checkGroups('language', 7);
  await buttons.first().click();
  await page.locator('[data-mode=ledger]').click();
  assert.equal(await first.locator('[data-view=ledger] [data-entry]').count(), 20);
  await more.click();
  assert.equal(await entries.count(), 40);
  await page.locator('#sort-menu summary').click();
  await page.locator('#sort-menu label').nth(1).click();
  assert.equal(params().get('view'), 'ledger');
  assert.equal(params().get('sort'), 'alpha');
  assert.equal(params().get('group'), 'language');
  const segment = page.locator('.ruler-bar button').first();
  await segment.click();
  assert.equal(await entries.count(), 24);
  assert.equal(await page.locator('#shelves').isVisible(), false);
  assert.equal(params().get('kind'), 'digital-edition');
  await page.locator('[data-community=no] .show-more').click();
  assert.equal(await entries.count(), 48);
  await segment.click();
  await checkGroups('language', 7);
  await axis('kind').click();
  assert(!params().has('group'));
  await page.locator('[data-mode=cards]').click();
  await page.locator('#filter-toggle').click();
  await settle(page, '#dock');
  await page.locator('#dock [data-facet=subjects] .facet-options').hover();
  const beforeWheel = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 420);
  await wait(page, (before) => scrollY - before >= 419, beforeWheel);
  await page.locator('#matrix label').first().click();
  assert.equal(await entries.count(), 24);
  await page.locator('#tokens button').last().click();
  await checkGroups('kind', 6);
  assert.equal((await read(page)).chargeLevel, 0);
  await page.close();

  const topic = await open(1280, 800, 'midnight', '/en/topic/philosophy/');
  assert.equal(await topic.locator('#shelves').count(), 0);
  assert.equal(await topic.locator('[data-entry]').count(), 24);
  await topic.locator('.show-more').click();
  assert.equal(await topic.locator('[data-entry]').count(), 48);
  await layout(topic);
  await topic.close();
}

async function settle(page, selector) {
  await page
    .locator(selector)
    .evaluate((el) =>
      Promise.allSettled(
        el.getAnimations({ subtree: true }).map((animation) => animation.finished),
      ),
    );
}

async function frameCatalog(page, name, anchor = '.ruler') {
  await page.mouse.move(1, 1);
  await page.locator(anchor).evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 20));
  await settle(page, '#explorer');
  await page.evaluate(() => document.fonts.ready);
  await snapshot(page, name);
}

async function search() {
  const page = await open(1440, 900, 'midnight');
  const query = page.locator('#query');
  const idle = await read(page);
  const assertQuiet = async () => {
    const live = await read(page);
    assert.equal(live.fronts, 0);
    assert.equal(live.kicks, 0);
    assert.equal(live.waves.length, 0);
    assert(Math.abs(live.angularVelocity - 0.063) < 0.01);
  };
  await query.click();
  await wait(page, () => window.pole.tiltX < -0.02);
  await assertQuiet();
  await query.press('K');
  await page.waitForTimeout(68);
  await query.press('a');
  await assertQuiet();
  await page.waitForTimeout(68);
  await query.press('n');
  await page.waitForTimeout(68);
  await query.press('t');
  await page.evaluate(() => {
    window.typed = performance.now();
  });
  await wait(
    page,
    () => location.search.includes('q=Kant') && document.querySelector('[data-entry]'),
  );
  await assertQuiet();
  assert.equal((await read(page)).focusRatio, 1);
  await wait(page, () => window.paint.kicks === 1);
  const delay = await page.evaluate(() => performance.now() - window.typed);
  assert(delay > 360 && delay < 650, 'idle delay ' + delay);
  const turning = await read(page);
  assert(!turning.fronts && turning.angularVelocity > 0.55);
  await wait(page, () => window.paint.fronts && window.paint.rings);
  const live = await read(page);
  assert.equal(live.fronts, 1);
  assert.equal(live.kicks, 1);
  assert(live.spin - idle.spin > 0.1 && live.ra - idle.ra > 1);
  assert(live.charge > 0 && live.chargeLevel === 0);
  assert.equal(live.focusRatio, Number(await page.locator('output b').innerText()) / 198);
  assert(live.focusRatio > 0 && live.focusRatio < 1);
  assert.equal(live.waves.length, 1);
  const [wave] = live.waves;
  assert(wave.radius >= live.outerRadius && wave.x === live.originX && wave.y === live.originY);
  assert.equal(live.ringX, live.originX);
  assert.equal(live.ringY, live.originY);
  await query.press('Enter');
  await query.press('Space');
  await page.waitForTimeout(500);
  assert.equal((await read(page)).kicks, 1);
  assert.equal((await read(page)).fronts, 1);
  console.log(
    'Kant, 68ms gaps. Zero premature kicks or waves, one turn at',
    delay.toFixed(),
    'ms, sky RA shift',
    (live.ra - idle.ra).toFixed(1),
    'px, one rim crossing',
  );

  const eraseTime = await page.evaluate(() => performance.now());
  await page.locator('#erase').click();
  await wait(page, () => window.pole.angularVelocity < -0.2 && window.pole.focusRatio === 1);
  assert(await page.evaluate((start) => performance.now() - start < 300, eraseTime));
  const recoil = await read(page);
  await wait(page, () => window.paint.fronts === 2);
  assert.equal((await read(page)).kicks, 2);
  await query.blur();
  await wait(
    page,
    () =>
      !window.pole.waves.length &&
      window.pole.charge < 0.02 &&
      Math.abs(window.pole.angularVelocity - 0.063) < 0.01,
  );
  assert((await read(page)).spin < recoil.spin);

  // No filtering or impulses during IME composition, including the candidate Enter.
  await query.focus();
  await query.dispatchEvent('compositionstart');
  await query.fill('kangde');
  await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await page.waitForTimeout(480);
  assert.equal((await read(page)).kicks, 2);
  assert.equal(await page.locator('output b').innerText(), '198');
  await query.fill('康德');
  await query.dispatchEvent('compositionend');
  const beforeEnter = await read(page);
  const enterTime = await page.evaluate(() => performance.now());
  await query.press('Enter');
  await wait(page, () => window.paint.kicks === 3 && window.pole.focusRatio < 1);
  assert(await page.evaluate((start) => performance.now() - start < 300, enterTime));
  assert.equal((await read(page)).fronts, 2, 'Enter must start the turn before the sky wave');
  await wait(page, () => window.paint.fronts === 3);
  const entered = await read(page);
  assert(entered.ra - beforeEnter.ra > 1 && entered.waves[0].radius >= entered.outerRadius);
  await page.waitForTimeout(500);
  assert.equal((await read(page)).fronts, 3);
  assert.equal((await read(page)).kicks, 3);
  console.log(
    'Erase, repeat Enter, whitespace and IME composition passed. Enter gave one turn and sky wave',
  );

  await page.evaluate(() => scrollTo(0, 525));
  await wait(page, () => window.pole.originY === 0);
  await query.fill('zzzzzzzzzzzz');
  await wait(page, () => !document.querySelector('#absent').hidden);
  assert.equal((await read(page)).kicks, 3);
  await wait(page, () => !window.pole.focusRatio && window.pole.waves.some((w) => w.y === 0));
  assert.equal((await read(page)).fronts, 4);
  await query.press('Backspace');
  await wait(page, () => window.paint.fronts === 5);
  assert((await read(page)).angularVelocity > 0, 'a shortened non-empty query still turns forward');
  await page.locator('#erase').click();
  await wait(page, () => window.pole.angularVelocity < 0 && window.paint.fronts === 6);
  assert.equal(await page.locator('.shelf-toggle[aria-expanded="false"]').count(), 6);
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
  assert(
    rate >= 57 && intervals[Math.floor(intervals.length * 0.95)] < 22,
    'expected near-60 Hz frame cadence during Coniunctio',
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
  await wait(
    page,
    () => document.querySelector('[data-entry]') && location.search.includes('q=Kant'),
  );
  await page.waitForTimeout(450);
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

async function allEntries(page, decode = false) {
  const inventory = await page.evaluate(async (decode) => {
    document.querySelector('#toggle-shelves[aria-expanded=false]')?.click();
    for (const more of document.querySelectorAll('.atlas-shelf .show-more')) {
      while (!more.hidden) {
        const before = more.previousElementSibling.childElementCount;
        more.click();
        if (more.previousElementSibling.childElementCount <= before)
          throw Error('Pagination stalled');
      }
    }
    const rows = [...document.querySelectorAll('.atlas-shelf [data-entry]')];
    const images = [...document.querySelectorAll('.print img')];
    if (decode) {
      // Only force offscreen captures after all their pages have been requested.
      await Promise.all(
        images.map((img) => {
          img.loading = 'eager';
          return img.decode();
        }),
      );
    }
    return {
      count: rows.length,
      unique: new Set(rows.map((row) => row.dataset.entry)).size,
      captured: new Set(images.map((img) => img.src)).size,
      specimens: rows
        .filter((row) => row.querySelector('.specimen'))
        .map((row) => row.dataset.entry)
        .sort(),
      complete: [...document.querySelectorAll('.atlas-shelf')].every(
        (shelf) =>
          shelf.querySelectorAll('[data-entry]').length ===
          Number(shelf.querySelector('.shelf-count').innerText),
      ),
    };
  }, decode);
  assert.deepEqual(inventory, {
    count: 198,
    unique: 198,
    captured: 196,
    complete: true,
    specimens: ['heidelberg-university-publishing-heiup', 'heidok-heidelberger-dokumentenserver'],
  });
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
      for (const phase of ['daylight', 'midnight']) {
        if (phase === 'midnight') {
          await page.evaluate(() => document.querySelector('input[value=midnight]').click());
          await wait(page, () => document.documentElement.dataset.sky === 'midnight');
        }
        assert.equal(await page.locator('.shelf-toggle[aria-expanded=false]').count(), 6);
        await layout(page);
        if (path === '/' && w === 1440 && phase === 'daylight')
          await frameCatalog(page, 'desktop-daylight-shelves');
        if (path === '/' && w === 390 && phase === 'midnight')
          await frameCatalog(page, 'mobile-midnight-shelves', '#explorer');
        for (const axis of ['subject', 'language', 'kind']) {
          await page.locator('[data-group=' + axis + ']').click();
          await layout(page);
        }
        await page.locator('#filter-toggle').click();
        await layout(page);
        if (path === '/' && w === 1440 && phase === 'midnight')
          await frameCatalog(page, 'desktop-matrix-open', '#explorer');
        if (path === '/de/' && w === 1280) {
          await page.locator('#narrow').fill('Gegenwartsphilosophie');
          assert.equal(await page.locator('[data-facet=subjects] label:visible').count(), 1);
          await page.locator('#narrow').fill('');
        }
        await page.locator(w >= 960 ? '#filter-toggle' : '#cancel').click();
        await wait(
          page,
          () => !document.querySelector('dialog').open && document.querySelector('#matrix').hidden,
        );
        await allEntries(page, w === 1440 && path === '/' && phase === 'daylight');
        await layout(page);
        await page.locator('[data-mode=ledger]').click();
        assert.equal(
          await page.locator('.atlas-shelf:first-child [data-view=ledger] [data-entry]').count(),
          20,
        );
        await allEntries(page);
        if (w < 960) {
          const tracks = await page
            .locator('.entry-heading')
            .first()
            .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' '));
          assert.equal(tracks.length, 2);
          assert.equal(tracks[0], '84px');
        }
        await layout(page);
        await page.locator('#toggle-shelves').click();
        await wait(page, () => !document.querySelector('[data-entry]'));
        await page.locator('[data-mode=cards]').click();
      }
      await page.close();
    }
    console.log(w + '×' + h, 'passed in zh, de and fr, daylight and midnight');
  }
  console.log(
    '24 layouts — 198 unique resources, 196 WebPs and 2 Heidelberg specimens, 44px controls, no clipping or overflow',
  );
}

async function deepLinks() {
  const mobile = await open(390, 844, 'daylight', '/?view=ledger', 'reduce');
  await mobile.locator('.shelf-toggle').first().click();
  assert.equal(await mobile.locator('[data-view=ledger] [data-entry]').count(), 20);
  await mobile.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll('.print img')].slice(0, 4).map((img) => {
        img.loading = 'eager';
        return img.decode();
      }),
    ),
  );
  await frameCatalog(mobile, 'mobile-daylight-shelf-open-ledger', '#explorer');
  await mobile.locator('#filter-toggle').tap();
  await mobile.locator('#tray input[name=languages][value=de]').check();
  await mobile.locator('#apply').tap();
  await wait(
    mobile,
    () => document.querySelectorAll('[data-community=no] [data-entry]').length === 24,
  );
  await mobile.locator('#tokens button').last().tap();
  assert.equal(await mobile.locator('.shelf-toggle[aria-expanded=false]').count(), 6);
  await mobile.close();

  const page = await open(
    1280,
    800,
    'daylight',
    '/ja/?group=subject&view=ledger&sort=alpha&lang=de&cap=full-text&subject=kant&access=open&q=Kant',
    'reduce',
  );
  const matches = page.locator('[data-view=ledger] [data-entry]');
  assert((await matches.count()) > 0);
  assert.equal(await page.locator('.atlas-filter-token').count(), 4);
  await page.locator('#erase').click();
  await page.locator('#tokens button').last().click();
  assert.equal(await page.locator('.shelf-toggle[aria-expanded=false]').count(), 8);
  assert.equal(new URL(page.url()).search, '?sort=alpha&view=ledger&group=subject');
  await page.locator('.shelf-toggle').first().click();
  await layout(page);
  await page.close();

  const english = await open(1280, 800, 'dawn', '/en/?group=language', 'reduce');
  assert.equal(await english.locator('.shelf-toggle[aria-expanded=false]').count(), 7);
  await english.locator('.shelf-toggle').first().press('Enter');
  await english.locator('.atlas-tag-btn').first().click();
  assert.equal(await english.locator('#shelves').isVisible(), false);
  assert.equal(await english.locator('[data-entry]').count(), 24);
  await layout(english);
  await english.close();
  console.log('Direct links, mobile filter drawer, keyboard and card tags passed');
}

try {
  await shelves();
  await deepLinks();
  await search();
  await layouts();
  await awakening();
  await wheel();
  await reduced();
  await phases();
  assert.deepEqual(errors, []);
  console.log('No console or page errors');
} finally {
  await browser.close();
}

import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

test('prerender holds the crossing, storage, presence and Turnstile until activation', async ({ page }) => {
  const calls: string[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(document, 'prerendering', { configurable: true, value: true });
    Object.assign(window, { sockets: 0, WebSocket: class {
      constructor() { Reflect.set(window, 'sockets', Reflect.get(window, 'sockets') + 1); }
      close() {}
    } });
  });
  await page.route('**/api/presence', (route) => {
    calls.push('presence');
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/config', (route) => {
    calls.push('config');
    return route.fulfill({ json: { submissionsEnabled: true, turnstileSiteKey: 'test' } });
  });
  await page.route('https://challenges.cloudflare.com/**', (route) => {
    calls.push('widget');
    return route.fulfill({ contentType: 'application/javascript', body: 'window.turnstile = { render() {} }' });
  });
  await page.goto('/submit/#sky=midnight', { referer: 'https://rinshiu.com/' });
  const html = page.locator('html');
  const sockets = () => page.evaluate(() => Reflect.get(window, 'sockets'));
  expect(await sockets()).toBe(0);
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('rinshiu:sky'))).toBeNull();
  await expect(html).toHaveAttribute('data-sky', 'midnight');
  await expect(html).toHaveAttribute('data-prerendering', '');
  await expect(html).toHaveAttribute('data-arriving', 'crossing');
  await expect(page.locator('.wordmark a:last-child')).toHaveCSS('animation-play-state', 'paused');
  await page.evaluate(() => {
    Object.defineProperty(document, 'prerendering', { value: false });
    document.dispatchEvent(new Event('prerenderingchange'));
  });
  await expect.poll(sockets).toBe(1);
  await expect.poll(() => [...calls].sort()).toEqual(['config', 'presence', 'widget']);
  await expect(html).not.toHaveAttribute('data-prerendering');
  await expect(page).toHaveURL('/submit/');
  expect(await page.evaluate(() => localStorage.getItem('rinshiu:sky'))).toBe('midnight');
  await expect(html).not.toHaveAttribute('data-arriving');
});

test('carried sky respects the locale and ignores invalid fragments', async ({ page }) => {
  const home = page.locator('.wordmark a:first-child');
  await page.goto('/fr/about/#sky=bad');
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/en/');
  expect(await page.evaluate(() => localStorage.getItem('rinshiu:sky'))).toBeNull();
  await page.goto('/ja/?kind=dictionary#sky=midnight');
  await expect(page).toHaveURL('/ja/?kind=dictionary');
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/ja/#sky=midnight');
  await expect(page.locator('[name=sky][value=midnight]')).toBeChecked();
  await page.locator('[popovertarget=settings]').click();
  await page.locator('[name=sky][value=auto]').check();
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/ja/#sky=auto');
  await page.goto('/de/about/');
  await expect(page.locator('a[href="https://rinshiu.com/en/#sky=auto"]')).toHaveCount(2);
});

test('each page type has one horizon and exact CSP coverage for the two allowed prerender targets', async ({ page }) => {
  for (const path of ['/', '/en/topic/kant/', '/de/item/kant-atlas/', '/fr/submit/', '/ja/about/', '/missing/']) {
    const response = await page.goto(path);
    if (!response) throw Error(`Missing response for ${path}`);
    expect(response.status(), path).toBe(path === '/missing/' ? 404 : 200);
    const headers = response.headers();
    expect(headers['supports-loading-mode']).toBe('credentialed-prerender');
    await expect(page.locator('#horizon')).toHaveCount(1);
    await expect(page.locator('link[rel=expect][href="#horizon"][blocking=render]')).toHaveCount(1);
    const scripts = page.locator('script[type=speculationrules]');
    await expect(scripts).toHaveCount(1);
    expect(JSON.parse(await scripts.textContent() ?? 'null')).toEqual({
      prerender: [
        { where: { and: [
          { href_matches: '/*' },
          { selector_matches: expect.stringContaining('.entry h2 a') },
          { not: { selector_matches: '[aria-current], [data-returns], [target]' } },
        ] }, eagerness: 'moderate' },
        { where: { href_matches: 'https://rinshiu.com/*' }, eagerness: 'moderate' },
      ],
    });
    const inline = await page.locator('script:not([src]):not([type="application/json"]):not([type="application/ld+json"])').allTextContents();
    const hashes = inline.map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
    const policy = headers['content-security-policy'].split(';').find((rule) => rule.trim().startsWith('script-src '));
    expect(policy?.match(/'sha256-[^']+'/g)?.sort(), path).toEqual(hashes.sort());
  }
});

test('only first visits and main-site crossings animate the chart', async ({ page }) => {
  // The page can finish its entrance before load. Observe each document from the start.
  await page.addInitScript(() => {
    const arrival = { marked: false, starts: [] as string[] };
    Reflect.set(window, 'chartArrival', arrival);
    new MutationObserver((changes) => {
      arrival.marked ||= changes.some(({ target }) => target === document.documentElement);
    }).observe(document, { subtree: true, attributeFilter: ['data-arriving'] });
    document.addEventListener('animationstart', ({ animationName, target, pseudoElement }) => {
      if (pseudoElement || (animationName !== 'kindle' && animationName !== 'gather' && animationName !== 'point')) return;
      const selector = animationName === 'gather' ? '.star' : '.star i';
      if (target === document.querySelector(selector)) {
        arrival.starts.push(`${document.documentElement.dataset.arriving}:${animationName}`);
      }
    });
  });
  const expectArrival = async (...expected: string[]) => {
    await expect(page.locator('html')).not.toHaveAttribute('data-arriving');
    const { marked, starts } = await page.evaluate(() => Reflect.get(window, 'chartArrival'));
    expect(marked).toBe(expected.length > 0);
    expect(starts.sort()).toEqual(expected.sort());
  };

  await page.goto('/');
  await expectArrival('first:kindle');
  await page.reload();
  await expectArrival();
  await page.locator('.masthead-nav a[href="/about/"]').click();
  await expect(page).toHaveURL('/about/');
  await expectArrival();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expectArrival();
  await page.goto('/en/', { referer: 'https://rinshiu.com/' });
  await expectArrival('crossing:gather', 'crossing:point');
});

test('releasing the wordmark elsewhere cancels departure and history restoration resyncs sky', async ({ page }) => {
  await page.goto('/en/');
  const html = page.locator('html');
  const home = page.locator('.wordmark a:first-child');
  await home.hover();
  await page.mouse.down();
  await expect(html).toHaveAttribute('data-leaving', '');
  await expect(page.locator('.masthead')).toHaveCSS('opacity', '0');
  await page.mouse.move(400, 300, { steps: 4 });
  await page.mouse.up();
  await expect(html).not.toHaveAttribute('data-leaving');
  await expect(page.locator('.masthead')).toHaveCSS('opacity', '1');
  await expect(page).toHaveURL('/en/');
  await page.evaluate(() => {
    localStorage.setItem('rinshiu:sky', 'dawn');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(html).toHaveAttribute('data-sky', 'dawn');
  await expect(html).not.toHaveAttribute('data-turning');
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/en/#sky=dawn');
  await page.evaluate(() => {
    localStorage.removeItem('rinshiu:sky');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(html).toHaveAttribute('data-sky-mode', 'auto');
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/en/');
});

test('restoration keeps a carried sky when storage throws', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage disabled', 'SecurityError'); },
    });
  });
  await page.goto('/en/#sky=dawn');
  await expect(page).toHaveURL('/en/');
  const html = page.locator('html');
  const home = page.locator('.wordmark a:first-child');
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(html).toHaveAttribute('data-sky-mode', 'dawn');
  await expect(html).toHaveAttribute('data-sky', 'dawn');
  await expect(home).toHaveAttribute('href', 'https://rinshiu.com/en/#sky=dawn');
});

async function recordTransitions(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    function record(transition: ViewTransition) {
      Reflect.set(window, 'captures', null);
      transition.ready.then(() => {
        const animations = document.getAnimations();
        const names = animations.map((animation) => (animation.effect as KeyframeEffect).pseudoElement);
        const motion = animations.filter((a) => a instanceof CSSAnimation);
        Reflect.set(window, 'motion', motion.map((a) => a.animationName));
        Reflect.set(window, 'chartMotion', motion.find((a) => (a.effect as KeyframeEffect).pseudoElement?.endsWith('(chart)'))?.animationName);
        Reflect.set(window, 'captures', [...new Set(names.filter((name) => name?.startsWith('::view-transition')))]);
      }, () => Reflect.set(window, 'captures', ['skipped']));
    }
    addEventListener('pagereveal', (event) => {
      if (event.viewTransition) record(event.viewTransition);
      else Reflect.set(window, 'captures', []);
    });
    addEventListener('DOMContentLoaded', () => {
      addEventListener('pageswap', () => {
        const titles = document.querySelectorAll<HTMLElement>('[style*="view-transition-name: headline"]');
        sessionStorage.setItem('oldTitles', JSON.stringify(Array.from(titles, (node) => node.textContent)));
      });
    });
    if (document.startViewTransition) {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        const transition = start(update);
        record(transition);
        return transition;
      };
    }
  });
}

async function captures(page: Page): Promise<string[]> {
  await page.waitForFunction(() => Array.isArray(Reflect.get(window, 'captures')));
  return page.evaluate(() => Reflect.get(window, 'captures'));
}

async function cleared(page: Page) {
  await expect(page.locator('[style*="view-transition-"], [style*="content-visibility"]')).toHaveCount(0);
}

async function expectRootSkyTurn(page: Page) {
  await page.locator('[popovertarget=settings]').click();
  await page.locator('[name=sky][value=midnight]').check();
  await expect(page.locator('html')).toHaveAttribute('data-sky', 'midnight');
  const turn = await captures(page);
  expect(turn).toContain('::view-transition-new(root)');
  expect(turn.every((name) => name.endsWith('(root)'))).toBe(true);
}

test('ledger title returns to its row at a restored scroll offset', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/');
  await page.evaluate(() => scrollTo(0, 1500));
  const links = page.locator('.entry h2 a');
  const title = links.nth(await links.evaluateAll((nodes) => nodes.findIndex((node) => node.getBoundingClientRect().top > 180)));
  const text = await title.innerText();
  await title.click();
  await expect(page.locator('h1')).toHaveText(text);
  const forward = await captures(page);
  expect(forward).toEqual(expect.arrayContaining(['::view-transition-old(headline)', '::view-transition-new(headline)', '::view-transition-new(horizon)']));
  expect(forward).not.toContain('::view-transition-old(horizon)');
  await cleared(page);
  await expect(page.locator('.band-back')).toHaveAttribute('data-returns', '');
  await page.locator('.band-back').click();
  await expect(page).toHaveURL('/en/');
  const back = await captures(page);
  expect(back).toEqual(expect.arrayContaining(['::view-transition-old(headline)', '::view-transition-new(headline)']));
  await cleared(page);
  expect(await page.evaluate(() => scrollY)).toBe(1500);
  expect(await page.evaluate(() => Reflect.get(window, 'motion'))).toContain('shrink');
});

test('cards pair the picture and title while the chart sets, and a filtered return opens the full index', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/?view=cards&lang=de');
  const card = page.locator('.entry[data-id=kant-atlas]');
  await page.evaluate(() => scrollTo(0, 570));
  await expect(card.locator('.entry-shot')).toBeInViewport();
  await expect(page.locator('.chart')).toBeInViewport();
  await card.locator('h2 a').click();
  await expect(page).toHaveURL('/en/item/kant-atlas/');
  expect(await captures(page)).toEqual(expect.arrayContaining([
    '::view-transition-old(headline)', '::view-transition-new(headline)',
    '::view-transition-old(shot)', '::view-transition-new(shot)',
    '::view-transition-old(horizon)', '::view-transition-new(horizon)', '::view-transition-old(chart)',
  ]));
  const nested = await page.evaluate(() => CSS.supports('selector(::view-transition-group-children(horizon))'));
  const motion = await page.evaluate(() => Reflect.get(window, 'motion'));
  expect(await page.evaluate(() => Reflect.get(window, 'chartMotion'))).toBe(nested ? 'set' : 'leave');
  expect(motion).toContain('grow');
  await cleared(page);
  const back = page.locator('.band-back');
  await expect(back).not.toHaveAttribute('data-returns');
  await back.click();
  await expect(page).toHaveURL('/en/');
  expect(await captures(page)).toContain('::view-transition-new(chart)');
  expect(await page.evaluate(() => Reflect.get(window, 'chartMotion'))).toBe(nested ? 'ascend' : 'arrive');
});

test('a visible card screenshot travels even when the title is below the viewport', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/?view=cards');
  const card = page.locator('.entry[data-id=kant-atlas]');
  const shot = card.locator('.entry-shot');
  await expect(shot).toBeVisible();
  await shot.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    scrollBy(0, rect.bottom - innerHeight - 30);
  });
  const box = await shot.boundingBox();
  if (!box) throw Error('Missing card screenshot');
  await expect(shot).toBeInViewport();
  expect(await card.locator('h2 a').evaluate((node) => node.getBoundingClientRect().top >= innerHeight)).toBe(true);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL('/en/item/kant-atlas/');
  const forward = await captures(page);
  expect(forward).toEqual(expect.arrayContaining(['::view-transition-old(shot)', '::view-transition-new(shot)']));
  expect(forward).not.toContain('::view-transition-old(headline)');
  await cleared(page);
});

test('navigating during a view switch pairs headlines and leaves a clean catalogue on return', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/?view=cards#sky=daylight');
  await page.evaluate(() => scrollTo(0, 700));
  await page.locator('#previews').uncheck();
  await page.locator('#catalog[data-view=ledger] .entry[data-no="1"] h2[style*="view-transition-name"] a')
    .evaluate((link: HTMLAnchorElement) => link.click());
  await expect(page).toHaveURL('/en/item/edition-deutscher-idealismus/');
  const pair = ['::view-transition-old(headline)', '::view-transition-new(headline)'];
  const forward = await captures(page);
  expect(forward).toEqual(expect.arrayContaining(pair));
  expect(forward).not.toContain('::view-transition-old(entries)');
  await cleared(page);
  await page.goBack();
  await expect(page).toHaveURL('/en/');
  expect(await captures(page)).toEqual(expect.arrayContaining(pair));
  await expect(page.locator('html')).not.toHaveAttribute('data-switching');
  await cleared(page);
  await expectRootSkyTurn(page);
});

test('item to topic carries only the clicked subject into the topic title', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/item/kant-atlas/');
  const subject = page.locator('.meta a[href="/en/topic/kant/"]');
  const label = await subject.textContent();
  await subject.click();
  await expect(page).toHaveURL('/en/topic/kant/');
  expect(await captures(page)).toEqual(expect.arrayContaining(['::view-transition-old(headline)', '::view-transition-new(headline)']));
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('oldTitles') ?? 'null'))).toEqual([label]);
  await cleared(page);
  await page.locator('.band-back').click();
  await expect(page).toHaveURL('/en/');
  expect(await captures(page)).toEqual(expect.arrayContaining([
    '::view-transition-old(query)', '::view-transition-new(query)', '::view-transition-new(chart)',
  ]));
});

test('view switches carry visible row titles, then a sky turn on a record captures only the root', async ({ page }) => {
  await recordTransitions(page);
  await page.goto('/en/');
  await page.evaluate(() => scrollTo(0, 700));
  await page.locator('#previews').check();
  await expect(page.locator('#catalog')).toHaveAttribute('data-view', 'cards');
  const switched = await captures(page);
  expect(switched).toContain('::view-transition-old(entries)');
  expect(switched.some((name) => name.startsWith('::view-transition-group(t'))).toBe(true);
  await expect(page.locator('html')).not.toHaveAttribute('data-switching');
  await cleared(page);
  await page.goto('/en/item/kant-atlas/#sky=daylight');
  await expectRootSkyTurn(page);
});

test('reduced motion skips arrival, departure and cross-document transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordTransitions(page);
  await page.goto('/en/', { referer: 'https://rinshiu.com/' });
  await expect(page.locator('html')).not.toHaveAttribute('data-arriving');
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length)).toBe(0);
  await page.locator('.wordmark a:first-child').hover();
  await page.mouse.down();
  await expect(page.locator('html')).not.toHaveAttribute('data-leaving');
  await page.mouse.move(400, 300);
  await page.mouse.up();
  await page.locator('.masthead-nav a[href="/en/about/"]').click();
  await expect(page).toHaveURL('/en/about/');
  expect(await captures(page)).toEqual([]);
});

// The two sites cannot share a view transition. One ends, and the other begins, with the same stars in the same places.
for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a crossing begins and ends in the deep sky at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route('https://rinshiu.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>rinshiu</title>' }));
    /** How far each star is from its place in the deep sky, and where the sky ends. */
    const measure = () => {
      const stars = [...document.querySelectorAll('.star i')].map((star) => star.getBoundingClientRect()).filter((box) => box.width);
      const off = stars.map((box, i) => Math.hypot(
        box.x + box.width / 2 - (0.5 + (i + 1) * 0.7548776662) % 1 * innerWidth,
        box.y + box.height / 2 - (0.5 + (i + 1) * 0.569840291) % 1 * innerHeight,
      ));
      const band = document.querySelector('.band')!;
      const ground = band.getBoundingClientRect().top + band.clientHeight * Number(getComputedStyle(band, '::before').scale.split(' ')[1] ?? 1);
      return { stars: stars.length, off: Math.max(...off), sky: Math.abs(ground - innerHeight) };
    };
    // Hold the animations at their first picture.
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      if (document.documentElement.dataset.arriving) for (const a of document.getAnimations()) { a.pause(); a.currentTime = 0; }
    }));
    await page.goto('/', { referer: 'https://rinshiu.com/' });
    const first = await page.evaluate(measure);
    expect(first.stars).toBeGreaterThan(30);
    expect(first.off).toBeLessThan(2);
    expect(first.sky).toBeLessThan(2);
    for (const words of ['.band-text', '.query', '.masthead']) await expect(page.locator(words)).toHaveCSS('opacity', '0');
    await expect(page.locator('html')).not.toHaveAttribute('data-arriving');
    await expect(page.locator('.masthead')).toHaveCSS('opacity', '1');

    // The stars leave while the button is held, so the last picture can be measured.
    await page.locator('.wordmark a:first-child').hover();
    await page.mouse.down();
    await expect.poll(async () => (await page.evaluate(measure)).off).toBeLessThan(2);
    expect((await page.evaluate(measure)).sky).toBeLessThan(2);
    await page.mouse.up();
    await expect(page).toHaveURL('https://rinshiu.com/');
  });
}

import { expect, test as base, type Page } from '@playwright/test';
import { getCatalog } from '../src/lib/catalog';

const openCount = getCatalog().ruler.totalOpenCount;

const test = base.extend({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /Content.Security.Policy/i.test(message.text())) problems.push(message.text());
    });
    await page.route(/^https:/, (route) => route.abort());
    await use(page);
    expect(problems).toEqual([]);
  },
});

test('searching narrows the list and the chart, and the address can be shared', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.entry')).toHaveCount(openCount);
  await page.locator('#query').fill('MEGA');
  await expect(page.locator('#count')).not.toHaveText(`${openCount} 项`);
  await expect(page.locator('.entry:visible').first()).toContainText(/Marx|MEGA/);
  await expect(page.locator('.star[data-none]').first()).toBeAttached();
  await expect(page).toHaveURL(/\?q=MEGA$/);
  const count = await page.locator('#count').textContent();
  await page.reload();
  await expect(page.locator('#count')).toHaveText(count!);
  await page.locator('#erase').click();
  await expect(page.locator('#count')).toHaveText(`${openCount} 项`);
});

test('a star filters by language and form, and a second click clears it', async ({ page }) => {
  await page.goto('/en/');
  const star = page.locator('.star[data-language="de"][data-kind="digital-edition"]');
  const n = (await star.getAttribute('aria-label'))!.match(/\d+$/)![0];
  await star.click();
  await expect(page.locator('.entry:visible')).toHaveCount(Number(n));
  await expect(page).toHaveURL('/en/?kind=digital-edition&lang=de');
  await expect(star).toHaveAttribute('aria-current', 'true');
  await star.click();
  await expect(page.locator('#count')).toHaveText(`${openCount} entries`);
});

test('the filter sheet works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/fr/');
  await page.locator('.open-filters').click();
  await page.locator('#filters label', { hasText: 'Latin' }).click();
  await page.locator('#apply').click();
  await expect(page.locator('#filters')).toBeHidden();
  await expect(page.locator('#chips button').first()).toHaveText('Latin');
  await page.locator('#chips button').first().click();
  await expect(page.locator('#chips')).toBeEmpty();
});

test('an open filter sheet returns to the sidebar on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/en/');
  await page.locator('.open-filters').click();
  await expect(page.locator('#filters:popover-open')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(page.locator('#filters:popover-open')).toHaveCount(0);
  const sidebar = (await page.locator('#filters').boundingBox())!;
  const results = (await page.locator('#results').boundingBox())!;
  expect(results.x).toBeGreaterThan(sidebar.x + sidebar.width);
  expect(results.width).toBeGreaterThan(640);
});

test('preview toggles keep painting while the search index is pending', async ({ page }) => {
  const pending = Promise.withResolvers<void>();
  await page.route('**/search-index.json', async (route) => {
    await pending.promise;
    await route.continue();
  });
  await page.goto('/en/?q=Kant');
  try {
    await page.locator('#previews').check();
    await expect(page).toHaveURL(/view=cards/);
    await page.evaluate(() => {
      let frames = 0;
      function tick() {
        if (++frames === 4) document.body.dataset.painted = '';
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await expect(page.locator('body')).toHaveAttribute('data-painted', '', { timeout: 1500 });
  } finally {
    pending.resolve();
  }
  await expect(page.locator('#catalog')).toHaveAttribute('data-view', 'cards');
  await expect(page.locator('#count')).not.toHaveText(`${openCount} entries`);
});

test('the search failing to load is said and can be tried again', async ({ page }) => {
  await page.route('**/search-index.json', (route) => route.abort());
  await page.goto('/');
  await page.locator('#query').fill('Kant');
  await expect(page.locator('#count')).toHaveText('检索没有载入，请重试。');
  await page.unroute('**/search-index.json');
  await page.locator('#query').fill('Kant ');
  await page.locator('#query').press('Enter');
  await expect(page.locator('#count')).toHaveText(/^\d+ 项$/);
});

test('reports lead to the form with the entry chosen, and to GitHub when the form is off', async ({ page }) => {
  await page.goto('/item/kant-atlas/');
  await page.locator('.report').first().click();
  await expect(page.locator('#problem')).toBeVisible();
  await expect(page.locator('[name="itemId"]')).toHaveValue('kant-atlas');
  await expect(page.locator('#fallback a')).toHaveAttribute('href', /^https:\/\/github\.com\/.*issues\/new/);
});

for (const path of ['/', '/de/', '/ja/topic/hegel/', '/de/item/kant-atlas/', '/fr/submit/', '/en/about/', '/de/missing/']) {
  test('no sideways scrolling on small phones: ' + path, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('pages carry the security headers', async ({ request }) => {
  const res = await request.get('/');
  expect(res.headers()['content-security-policy']).toContain("default-src 'none'");
  expect(res.headers()['content-security-policy']).not.toContain('{');
  expect(res.headers()['strict-transport-security']).toBeTruthy();
});

const edition = '.star[data-language="de"][data-kind="digital-edition"]';

for (const lang of ['de', 'fr']) {
  test(`catalogue and item fit all sky colours and viewport widths in ${lang}`, async ({ page }) => {
    for (const path of [`/${lang}/`, `/${lang}/item/kant-atlas/`]) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [360, 390, 820, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const sky of ['dawn', 'daylight', 'twilight', 'midnight']) {
          const overflow = await page.evaluate((phase) => {
            document.documentElement.dataset.sky = phase;
            return document.documentElement.scrollWidth - innerWidth;
          }, sky);
          expect(overflow, `${path} at ${width} in ${sky}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  test(`chart stays put while reading a star in ${lang}`, async ({ page }) => {
    await page.goto(`/${lang}/`);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 950 });
      await page.mouse.move(1, 1);
      const top = () => page.locator('.chart').evaluate((chart) => chart.getBoundingClientRect().top);
      const before = await top();
      await page.locator(edition).hover();
      await expect(page.locator('#chart-note')).toHaveAttribute('data-reading', '');
      expect(await top()).toBe(before);
    }
  });
}

test('sighting lights the two coordinates and selection keeps them lit', async ({ page }) => {
  await page.goto('/en/');
  const star = page.locator(edition);
  const lit = page.locator('[data-lit]:visible');
  await star.hover();
  await expect(lit).toHaveCount(2);
  await expect(page.locator('.chart-kind[data-lit]')).toHaveAttribute('data-kind', 'digital-edition');
  await expect(page.locator('.meridians [data-lit]:visible')).toHaveAttribute('data-language', 'de');
  await page.mouse.move(1, 1);
  await expect(lit).toHaveCount(0);
  await star.click();
  await page.mouse.move(1, 1);
  await expect(lit).toHaveCount(2);
  await expect(star).toHaveAttribute('aria-current', 'true');
});

test('a debounced search keeps the hovered coordinates until the cell empties', async ({ page }) => {
  await page.goto('/en/');
  const star = page.locator(edition);
  await star.hover();
  const search = (value: string) => page.locator('#query').evaluate((input: HTMLInputElement, text) => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  await search('Kant');
  await expect(page.locator('#count')).not.toHaveText(`${openCount} entries`);
  await expect(star).not.toHaveAttribute('data-none');
  await expect(page.locator('[data-lit]:visible')).toHaveCount(2);
  await expect(page.locator('#chart-note span').last()).toHaveText((await star.getAttribute('aria-label'))!);
  await search('no-such-entry-xyz');
  await expect(star).toHaveAttribute('data-none', '');
  await expect(page.locator('[data-lit]:visible')).toHaveCount(0);
});

test('star size transitions only use scale', async ({ page }) => {
  await page.goto('/');
  const props = await page.locator(edition + ' i').evaluate((i) => getComputedStyle(i).transitionProperty);
  expect(props).toContain('scale');
  expect(props).not.toMatch(/width|height/);
});

test('chips keep identity and hand off focus without opening the keyboard', async ({ page }) => {
  await page.goto('/en/');
  await page.locator('[name=kind][value=digital-edition]').check();
  const chips = page.locator('#chips button');
  const original = await chips.first().elementHandle();
  await page.locator('[name=languages][value=de]').check();
  expect(await original.evaluate((button) => button === document.querySelector('#chips button'))).toBe(true);
  await expect(chips.first()).toHaveAccessibleName(/^Remove filter: /);
  await chips.first().click();
  await expect(chips.first()).toBeFocused();
  await chips.first().click();
  await expect(page.locator('#results')).toBeFocused();
});

test('French copy feedback reserves the longer label width', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }));
  await page.goto('/fr/item/kant-atlas/');
  await page.evaluate(() => document.fonts.ready);
  const copy = page.locator('#copy');
  const width = (await copy.boundingBox())!.width;
  await copy.click();
  await expect(copy).toHaveText((await copy.getAttribute('data-done'))!);
  expect((await copy.boundingBox())!.width).toBe(width);
});

test('the latest sky wins and reduced motion bypasses sky and view transitions', async ({ page }) => {
  await page.goto('/en/');
  const html = page.locator('html');
  await page.locator('[popovertarget=settings]').click();
  await page.evaluate(() => {
    for (const value of ['dawn', 'daylight', 'midnight']) document.querySelector<HTMLInputElement>(`[name=sky][value=${value}]`)!.click();
  });
  await expect(html).toHaveAttribute('data-sky', 'midnight');
  await expect(html).not.toHaveAttribute('data-turning');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    document.startViewTransition = () => { throw Error('unexpected transition'); };
    dispatchEvent(new StorageEvent('storage', { key: 'rinshiu:sky', newValue: 'twilight' }));
  });
  await expect(page.locator('[name=sky][value=twilight]')).toBeChecked();
  await expect(html).toHaveAttribute('data-sky', 'twilight');
  await page.keyboard.press('Escape');
  await page.locator('#previews').check();
  await expect(page.locator('#catalog')).toHaveAttribute('data-view', 'cards');
});

test('submission selects include only public catalogue items and access tiers', async ({ page, request }) => {
  const { items } = await (await request.get('/catalog.json')).json() as { items: { id: string; access: string }[] };
  await page.goto('/submit/');
  const ids = await page.locator('select[name=itemId] option').evaluateAll((options) =>
    options.map((option) => option.getAttribute('value')).filter(Boolean).sort());
  expect(ids).toEqual(items.filter((item) => item.access !== 'community-channel').map((item) => item.id).sort());
  await expect(page.locator('select[name=access] option[value=community-channel]')).toHaveCount(0);
});

test('a stale index failure cannot replace the count after clearing a query', async ({ page }) => {
  const pending = Promise.withResolvers<void>();
  await page.route('**/search-index.json', async (route) => {
    await pending.promise;
    await route.abort();
  });
  await page.goto('/en/?q=Kant');
  await page.locator('#erase').click();
  await expect(page).toHaveURL('/en/');
  const failed = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/search-index.json'));
  pending.resolve();
  await failed;
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.locator('#count')).toHaveText(`${openCount} entries`);
});

test('card pictures open their records without a third-party request', async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) external.push(request.url());
  });
  await page.goto('/en/');
  await page.locator('#previews').check();
  await expect(page.locator('#catalog')).toHaveAttribute('data-view', 'cards');
  await expect(page.locator('html')).not.toHaveAttribute('data-switching');
  const card = page.locator('.entry:has(img)').first();
  const href = await card.locator('h2 a').getAttribute('href');
  const picture = card.locator('.entry-shot');
  await picture.scrollIntoViewIfNeeded();
  await expect(picture.locator('img')).not.toHaveAttribute('data-waiting');
  const box = (await picture.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(href!);
  await expect(page.locator('.record .shot')).toBeVisible();
  expect(external).toEqual([]);
});

async function enableSubmissions(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      turnstile: {
        render(_: string, options: { callback(token: string): void }) {
          options.callback('test');
          return 'widget';
        },
        reset() {},
      },
    });
  });
  await page.route('**/api/config', (route) => route.fulfill({ json: { submissionsEnabled: true, turnstileSiteKey: 'test' } }));
}

test('a submission stays busy through two eight-second upstream waits and shows the issue', async ({ page }) => {
  await enableSubmissions(page);
  await page.clock.install();
  // Native AbortSignal.timeout uses the browser's own clock.
  await page.addInitScript(() => {
    AbortSignal.timeout = (ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms);
      return controller.signal;
    };
  });
  const pending = Promise.withResolvers<void>();
  await page.route('**/api/submit', async (route) => {
    await pending.promise;
    await route.fulfill({ status: 201, json: { ok: true, issueNumber: 42, issueUrl: 'https://github.com/example/atlas/issues/42' } });
  });
  await page.goto('/en/submit/');
  await page.locator('[name=title]').fill('Test');
  await page.locator('#suggest [name=url]').fill('https://example.org');
  const button = page.locator('#submit-form [type=submit]');
  await button.click();
  try {
    await page.clock.fastForward(16_000);
    await expect(page.locator('#submit-form')).toHaveAttribute('aria-busy', 'true');
    await expect(button).toBeDisabled();
  } finally {
    pending.resolve();
  }
  await expect(page.locator('#success a')).toBeFocused();
  await expect(page.locator('#success a')).toHaveAttribute('href', /issues\/42$/);
});

test('a non-JSON submission failure releases the send button and offers fallback', async ({ page }) => {
  await enableSubmissions(page);
  const pending = Promise.withResolvers<void>();
  await page.route('**/api/submit', async (route) => {
    await pending.promise;
    await route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad Gateway' });
  });
  await page.goto('/en/submit/');
  await page.locator('[name=title]').fill('Test');
  await page.locator('#suggest [name=url]').fill('https://example.org');
  const form = page.locator('#submit-form');
  const button = form.locator('[type=submit]');
  await button.click();
  await expect(form).toHaveAttribute('aria-busy', 'true');
  await expect(button).toBeDisabled();
  pending.resolve();
  await expect(form.locator('[role=alert]')).toBeVisible();
  await expect(page.locator('#fallback')).toBeVisible();
  await expect(form).not.toHaveAttribute('aria-busy');
  expect(await button.evaluate((el) => el.style.minInlineSize)).toBe('');
});

test('presence ignores malformed messages and stale peers after page restoration', async ({ page }) => {
  await page.route('**/api/presence', (route) => route.fulfill({ json: { ok: true } }));
  await page.addInitScript(() => {
    const peers: WebSocket[] = [];
    class Peer {
      close() {}
      constructor() { peers.push(this as unknown as WebSocket); }
    }
    Object.assign(window, { WebSocket: Peer, peers });
  });
  await page.goto('/en/');
  const slot = page.locator('[data-online]');
  await page.waitForFunction(() => Reflect.get(window, 'peers').length === 1);
  await page.evaluate(() => {
    const peers: WebSocket[] = Reflect.get(window, 'peers');
    const frame = (online: number) => new MessageEvent('message', { data: JSON.stringify({ ok: true, online }) });
    peers[0].onmessage!(new MessageEvent('message', { data: 'bad frame' }));
    peers[0].onmessage!(frame(5));
    dispatchEvent(new Event('pagehide'));
    dispatchEvent(new Event('online'));
    if (peers.length !== 1) throw Error('Reopened a hidden page');
    dispatchEvent(new Event('pageshow'));
    peers[1].onmessage!(frame(3));
    peers[0].onmessage!(frame(9));
    peers[0].onclose!(new CloseEvent('close'));
  });
  await expect(slot).toBeVisible();
  await expect(slot).toContainText('3');
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await expect(slot).toBeHidden();
  await expect(slot).toContainText('3');
});

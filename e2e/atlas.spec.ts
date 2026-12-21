import { expect, test as base } from '@playwright/test';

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
  await expect(page.locator('.entry')).toHaveCount(200);
  await page.locator('#query').fill('MEGA');
  await expect(page.locator('#count')).not.toHaveText('200 项');
  await expect(page.locator('.entry:visible').first()).toContainText(/Marx|MEGA/);
  await expect(page.locator('.star[data-none]').first()).toBeAttached();
  await expect(page).toHaveURL(/\?q=MEGA$/);
  const count = await page.locator('#count').textContent();
  await page.reload();
  await expect(page.locator('#count')).toHaveText(count!);
  await page.locator('#erase').click();
  await expect(page.locator('#count')).toHaveText('200 项');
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
  await expect(page.locator('#count')).toHaveText('200 entries');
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

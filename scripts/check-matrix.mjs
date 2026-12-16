// Run against a local production preview with Playwright available locally or on NODE_PATH:
// node scripts/check-matrix.mjs http://127.0.0.1:4321/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
});

try {
  for (const [width, height] of [[1280, 800], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(process.argv[2] || 'http://127.0.0.1:4321/');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#filter-toggle').click();
    await page.locator('#dock').evaluate((dock) =>
      Promise.all(dock.getAnimations({ subtree: true }).map((a) => a.finished)),
    );

    for (const name of ['languages', 'subjects']) {
      const column = page.locator(`#dock .facet-options:has(input[name="${name}"])`);
      const { x, y, before } = await column.evaluate((list) => {
        list.scrollIntoView({ block: 'center' });
        const rect = list.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, before: scrollY };
      });
      await page.mouse.move(x, y);
      assert(await column.evaluate((list) => list.matches(':hover')), name);
      await page.mouse.wheel(0, 420);
      await page.waitForFunction((start) => scrollY - start > 200, before, { timeout: 2000 });
      const delta = await page.evaluate((start) => scrollY - start, before);
      assert(delta > 200, `${name} trapped the wheel at ${width}px`);
      assert.equal(await column.evaluate((list) => list.scrollTop), 0);
      console.log(`${width}px ${name} — page advanced ${delta}px`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}

// Run against a local production preview with Playwright available locally or on NODE_PATH:
// node scripts/check-matrix.mjs http://127.0.0.1:4321/
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
});
const errors = [];

try {
  for (const [width, height] of [
    [960, 740],
    [1199, 800],
    [1280, 800],
    [1440, 900],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(process.argv[2] || 'http://127.0.0.1:4321/');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#filter-toggle').click();
    await page
      .locator('#dock')
      .evaluate((dock) =>
        Promise.all(dock.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
    assert(
      await page.locator('#dock #matrix').evaluate((matrix) => {
        const style = getComputedStyle(matrix);
        return (
          style.overflowY === 'visible' &&
          style.maxHeight === 'none' &&
          style.overscrollBehaviorY === 'auto' &&
          matrix.scrollWidth <= matrix.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth
        );
      }),
      'matrix overflow at ' + width,
    );

    for (const name of ['languages', 'subjects']) {
      const column = page.locator(`#dock .facet-options:has(input[name="${name}"])`);
      const { x, y, before, columns, rows, count, free } = await column.evaluate((list) => {
        list.scrollIntoView({ block: 'center' });
        const rect = list.getBoundingClientRect();
        const style = getComputedStyle(list);
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          before: scrollY,
          columns: style.gridTemplateColumns.split(' ').length,
          rows: style.gridTemplateRows.split(' ').length,
          count: list.children.length,
          free:
            style.overflowY === 'visible' &&
            style.overscrollBehaviorY === 'auto' &&
            style.maxHeight === 'none' &&
            list.scrollHeight <= list.clientHeight &&
            list.scrollWidth <= list.clientWidth,
        };
      });
      assert(free, name);
      assert.equal(count, name === 'languages' ? 18 : 28);
      assert([2, 3].includes(columns) && rows === Math.ceil(count / columns));
      if (name === 'languages') assert.equal(rows, 9);
      await page.mouse.move(x, y);
      assert(await column.evaluate((list) => list.matches(':hover')), name);
      await page.mouse.wheel(0, 420);
      await page.waitForFunction((start) => scrollY - start >= 419, before, { timeout: 2000 });
      const delta = await page.evaluate((start) => scrollY - start, before);
      assert(Math.abs(delta - 420) <= 1, `${name} trapped the wheel at ${width}px`);
      assert.equal(await column.evaluate((list) => list.scrollTop), 0);
      console.log(
        `${width}px ${name} — ${columns} columns, ${rows} rows, page advanced ${delta}px`,
      );
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('No console or page errors');
} finally {
  await browser.close();
}

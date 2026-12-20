import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { assertPressCancelsOutside } from './support/drag-from-control.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(
    name + ': whole-ride stats retry, collapse, reuse the snapshot and link to charts',
    { timeout: 60_000 },
    async () => {
      const endpoint = getMockBootstrap(await startMockServer(11002, { safetyDisclaimerAccepted: true }));
      const browser = await engine.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          reducedMotion: 'reduce',
        });
        page.setDefaultTimeout(6000);
        if (name === 'chromium')
          await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
        await page.route(endpoint.origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
        await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
        let reads = 0;
        await page.route('**/api/session-data', async (route) => {
          if (route.request().postDataJSON().kind === 'rideStats' && ++reads === 1)
            return route.fulfill({ status: 400 });
          await route.continue();
        });
        await page.goto(endpoint.origin + '/#/sessions/session-1');
        const summary = page.getByRole('region', { name: 'Ride summary' });
        const toggle = summary.getByRole('button', { name: /^Ride summary / });
        const headlines = ['Distance', 'Max speed', 'Ride time', 'Total time'];
        const positions = async () =>
          Promise.all(
            headlines.map(async (label) => {
              const { x, y } = (await summary.getByText(label, { exact: true }).boundingBox())!;
              return [x, y];
            })
          );
        await toggle.getByText('Collapse').waitFor();
        // Overnight sessions include both dates in the local time range.
        const time = summary.locator('#ride-summary-times');
        const previousTime = await time.innerText();
        await time.evaluate((el) => {
          el.textContent = '20/12/2026, 8:10 pm – 21/12/2026, 7:21 am';
        });
        const title = (await summary.locator('#ride-summary-title').boundingBox())!;
        const action = (await toggle.getByText('Collapse').boundingBox())!;
        assert.ok(action.x > title.x && action.y < title.y + title.height, 'collapse stays beside the title');
        await time.evaluate((el, value) => {
          el.textContent = value;
        }, previousTime);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        await summary.getByRole('button', { name: 'Retry' }).tap();
        const voltage = summary.getByRole('button', { name: /^Pack voltage/ });
        await voltage.waitFor();
        assert.match(await voltage.innerText(), /55\.0 V/);
        await assertPressCancelsOutside(toggle);
        await toggle.click({ button: 'right' });
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        const expandedPositions = await positions();
        await toggle.getByText('Collapse').tap();
        await toggle.getByText('Expand').waitFor();
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await voltage.count(), 0);
        assert.deepEqual(await positions(), expandedPositions, 'headline figures stay in place');
        await toggle.press('Enter');
        await voltage.waitFor();
        assert.equal(reads, 2);
        const filter = page.getByRole('switch', { name: 'Filter charts by map' });
        const wholeRide = await voltage.innerText();
        await filter.tap();
        await summary.getByText(/Whole ride/).waitFor();
        assert.equal(await voltage.innerText(), wholeRide);
        await page.evaluate(() => window.scrollTo(0, 0));
        await voltage.tap();
        async function assertJump(id: string) {
          const target = page.locator('#session-chart-' + id);
          await page.waitForFunction((id) => document.activeElement?.id === 'session-chart-' + id, id);
          const top = await target.evaluate((el) => el.getBoundingClientRect().top);
          assert.ok(top > 0 && top < 600, 'visible chart at ' + top);
          assert.ok(
            await target.evaluate((el) => {
              const rect = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(rect.x + 10, rect.y + 15));
            }),
            'sticky controls do not obscure ' + id
          );
        }
        await assertJump('voltage');
        await page.evaluate(() => window.scrollTo(0, 0));
        await summary.getByRole('button', { name: /^Max speed/ }).press('Space');
        await assertJump('speedKph');
        assert.equal(await filter.getAttribute('aria-checked'), 'true');
        for (const [width, columns] of [
          [320, 2],
          [390, 2],
          [950, 4],
        ] as const) {
          await page.setViewportSize({ width, height: 740 });
          assert.ok(await summary.evaluate((el) => el.scrollWidth <= el.clientWidth));
          const starts = await summary
            .locator('.metrics > *')
            .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().left));
          assert.equal(new Set(starts).size, columns, 'all rows use the same columns at ' + width);
        }
        assert.equal(reads, 2);
      } finally {
        await browser.close();
        await stopMockServer();
      }
    }
  );
}

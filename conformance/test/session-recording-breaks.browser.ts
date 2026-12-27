import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { MockBackend } from '../../frontend/backend-mock/api-v1.ts';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  for (const reason of ['pause', 'connectionLoss', 'unknown'])
    for (const input of ['mouse', 'touch'])
      test(
        `${name}: ${reason} recording breaks support ${input} inspection, zoom and pan`,
        { timeout: 60_000 },
        async (t) => {
          // This fixture extends the mock's one-minute session to include an 80s break.
          t.mock.method(MockBackend.prototype, 'rideTimeIntervals', () => [
            [0, 10_000],
            [12_000, 20_000],
            [100_000, 120_000],
          ]);
          const browser = await engine.launch();
          const endpoint = getMockBootstrap(await startMockServer(11002, { safetyDisclaimerAccepted: true }));
          const page = await browser.newPage({
            viewport: { width: input === 'touch' ? 390 : 1100, height: input === 'touch' ? 844 : 760 },
            hasTouch: input === 'touch',
          });
          try {
            page.setDefaultTimeout(7000);
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            if (name === 'chromium')
              await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
            await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
            await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
            await page.routeWebSocket('**/api/ws?*', (socket) => {
              const server = socket.connectToServer();
              server.onMessage((raw) => {
                const message = JSON.parse(String(raw));
                if (message.result?.summary && message.result?.fields) {
                  message.result.summary.totalElapsedMs = 120_000;
                  message.result.summary.ridingElapsedMs = 38_000;
                  message.result.summary.endedAt = '2026-01-01T00:02:00Z';
                  message.result.snapshot.committedElapsedMs = 120_000;
                  message.result.recordingBreaks = [[20_000, 100_000, reason]];
                  // Exercise both a short recorded break and a plain timing delay.
                  if (input === 'touch') message.result.recordingBreaks.unshift([10_000, 12_000, reason]);
                }
                socket.send(JSON.stringify(message));
              });
            });
            await page.route('**/api/session-data', async (route) => {
              const response = await route.fetch();
              const value = await response.json();
              if (value.kind === 'series') {
                const source = [
                  [0, 0],
                  [10000, 0],
                  [12000, 1],
                  [20000, 1],
                  [100_000, 2],
                  [120_000, 2],
                ].filter(([time]) => time! >= value.range.startElapsedMs && time! <= value.range.endElapsedMs);
                for (const column of Object.values(value.columns))
                  Object.assign(column as object, {
                    elapsedMs: source.map(([time]) => time),
                    sequence: source.map((_, i) => i + 1),
                    generations: source.map(([, generation]) => generation),
                    values: source.map((_, i) => i * 5),
                  });
                // Isolated, equal readings on either side of a pause draw identical dots.
                if (reason === 'pause' && value.columns.estimatedBatteryLevel)
                  value.columns.estimatedBatteryLevel.values = source.map(([time]) =>
                    time === 20000 || time === 100_000 ? 0.5 : null
                  );
              }
              await route.fulfill({ response, json: value });
            });
            await page.goto(`${endpoint.origin}/#/sessions/session-1`);
            const chart = page.getByRole('img', { name: 'Speed over elapsed time', exact: true });
            await chart.waitFor();
            if (reason === 'pause') {
              const battery = page.getByRole('img', { name: 'Estimated battery level over elapsed time' });
              const dots = battery.locator('.telemetry-chart-trace');
              await dots.first().waitFor({ state: 'attached' });
              assert.equal(await dots.count(), 2);
              assert.equal(await dots.first().getAttribute('d'), await dots.last().getAttribute('d'));
              await page.getByText('Loading track…', { exact: true }).waitFor({ state: 'hidden' });
            }
            const toggleMap = page.getByRole('button', { name: 'Show/hide the map', exact: true });
            if (input === 'touch') await toggleMap.tap();
            else await toggleMap.click();
            await chart.evaluate((node) => node.scrollIntoView({ block: 'center' }));
            await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
            const separator = chart.locator('[data-recording-break]');
            const label = reason === 'pause' ? 'Paused' : 'Disconnected';
            await page.getByText(label + ' · 1m 20s', { exact: true }).waitFor();
            assert.equal(await page.getByRole('button', { name: 'Reset zoom', exact: true }).count(), 0);
            assert.equal(await separator.count(), 1);
            const description = await chart.evaluate(
              (node) => document.getElementById(node.getAttribute('aria-describedby')!)!.textContent!
            );
            assert.ok(description.includes(label + ' · 1:20 missing · 0:20–1:40'));
            assert.equal(await separator.locator('title').count(), 0);
            const plotBox = (await chart.boundingBox())!;
            assert.ok(Math.abs((await separator.boundingBox())!.x - plotBox.x - plotBox.width / 2) < 1);
            const paths = chart.locator('.telemetry-chart-trace');
            assert.equal(await paths.count(), 3, 'short gap remains a disconnected segment');
            assert.match((await paths.nth(1).getAttribute('d')) ?? '', /^M 96\.00 /, '2s gap retains width');

            let bounds = (await chart.boundingBox())!;
            // WebKit reports pointer coordinates at whole CSS pixels.
            const reading = page.getByText(/^1m (?:49\.9|50(?:\.1)?)s session time$/).first();
            const checkBreakReading = async () => {
              const tooltip = chart.locator('..').getByRole('status');
              // Either side of the collapsed break is a real reading.
              await tooltip.filter({ hasText: /(?:19\.9|20|1m 40(?:\.1)?)s session time/ }).waitFor();
              assert.doesNotMatch(await tooltip.innerText(), /paused|disconnected|missing/i);
              assert.match(await tooltip.innerText(), /Speed/);
            };
            if (input === 'touch') {
              const touch = (type: string, ratio: number, pointerId = 7) =>
                chart.dispatchEvent(type, {
                  pointerType: 'touch',
                  pointerId,
                  isPrimary: pointerId === 7,
                  button: 0,
                  buttons: type === 'pointerup' ? 0 : 1,
                  clientX: bounds.x + bounds.width * ratio,
                  clientY: bounds.y + bounds.height / 2,
                });
              // Check the painted pixels. The DOM can report the right geometry
              // even when WebKit leaves the top half at the previous position.
              const checkSeparator = async (ratio: number) => {
                await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
                const png = (await chart.screenshot()).toString('base64');
                const bands = await page.evaluate(
                  async ({ png, ratio }) => {
                    const image = new Image();
                    image.src = 'data:image/png;base64,' + png;
                    await image.decode();
                    const canvas = document.createElement('canvas');
                    canvas.width = image.width;
                    canvas.height = image.height;
                    const ctx = canvas.getContext('2d')!;
                    ctx.drawImage(image, 0, 0);
                    const pixels = ctx.getImageData(Math.round(image.width * ratio) - 3, 0, 7, image.height);
                    const hits = Array<number>(8).fill(0);
                    for (let y = 0; y < pixels.height; y++) {
                      for (let x = 0; x < pixels.width; x++) {
                        if (pixels.data[4 * (y * pixels.width + x)]! < 165) {
                          hits[Math.floor((y * hits.length) / pixels.height)]!++;
                          break;
                        }
                      }
                    }
                    return hits;
                  },
                  { png, ratio }
                );
                assert.ok(
                  bands.every((count) => count > 5),
                  'continuous dashed separator across bands ' + bands
                );
              };
              await touch('pointerdown', 0.3);
              await touch('pointerdown', 0.7, 8);
              await touch('pointermove', 0.1);
              await checkSeparator(0.4);
              await touch('pointermove', 0.3);
              await touch('pointermove', 0.9, 8);
              await checkSeparator(0.6);
              await touch('pointercancel', 0.9, 8);
              await touch('pointerup', 0.3);
              await checkSeparator(0.5);
              await touch('pointerdown', 0.8);
              await touch('pointermove', 0.75);
              await reading.waitFor();
              await touch('pointermove', 0.5);
              await checkBreakReading();
              await touch('pointerup', 0.5);
              assert.deepEqual(errors, []);
              return;
            }
            const move = (ratio: number) =>
              page.mouse.move(bounds.x + bounds.width * ratio, bounds.y + bounds.height / 2);
            await move(0.75);
            await reading.waitFor();
            await move(0.5);
            await checkBreakReading();
            const zoomed = page.waitForRequest(
              (request) =>
                request.url().endsWith('/api/session-data') &&
                request.postDataJSON().kind === 'series' &&
                request.postDataJSON().range.startElapsedMs > 0
            );
            await move(0.25);
            await page.mouse.down();
            await move(0.75);
            await page.mouse.up();
            const zoom = (await zoomed).postDataJSON().range;
            assert.ok(Math.abs(zoom.startElapsedMs - 10000) < 200);
            assert.ok(Math.abs(zoom.endElapsedMs - 110_000) < 200);
            await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
            // The ruler uses the same compressed axis as the plot. Halfway is the resume time.
            const ruler = page.getByRole('group', { name: 'Ride timeline' });
            await ruler.getByText('1:40', { exact: true }).waitFor();
            await ruler.getByText('2:00', { exact: true }).waitFor();
            bounds = (await chart.boundingBox())!;
            const panned = page.waitForRequest(
              (request) =>
                request.url().endsWith('/api/session-data') &&
                request.postDataJSON().kind === 'series' &&
                request.postDataJSON().range.startElapsedMs < 9000
            );
            await move(0.5);
            await page.mouse.down({ button: 'right' });
            await move(0.75);
            await page.mouse.up({ button: 'right' });
            const pan = (await panned).postDataJSON().range;
            assert.ok(Math.abs(pan.startElapsedMs - 5000) < 200);
            assert.ok(Math.abs(pan.endElapsedMs - 105_000) < 200);
            await page.getByRole('button', { name: 'Reset zoom', exact: true }).click();
            await separator.waitFor({ state: 'attached' });
            await page.getByRole('button', { name: 'Show/hide the map', exact: true }).click();
            const filter = page.getByRole('switch', { name: 'Filter charts by map', exact: true });
            await filter.waitFor();
            await filter.click();
            await page.getByText('Map controls the chart range.', { exact: false }).first().waitFor();
            await chart.scrollIntoViewIfNeeded();
            await separator.waitFor({ state: 'attached' });
            assert.equal(await separator.count(), 1, 'map selection composes with the recording break');
            assert.deepEqual(errors, []);
          } finally {
            await page.unrouteAll({ behavior: 'wait' });
            await browser.close();
            await stopMockServer();
          }
        }
      );
}

import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { ConformanceClient } from '../src/client.ts';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: session estimates and visible chart ranges on touch and keyboard`, { timeout: 60_000 }, async () => {
    const endpoint = getMockBootstrap(await startMockServer(11002, { safetyDisclaimerAccepted: true }));
    const browser = await engine.launch();
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(5000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
      let dense = false;
      await page.route('**/api/session-data', async (route) => {
        const response = await route.fetch();
        const value = await response.json();
        if (value.kind === 'series') {
          const readings: Record<string, number[]> = {
            speedKph: [0, 32.18688],
            controllerTempC: [25, 35],
            motorTempC: [20, 50],
            bmsCircuitryTempC: [27, 32],
            dutyCycle: [0, 0.42],
            remoteInput: [-1, 1],
            motorLoad: [0, 0.6],
            batteryLoad: [0, 0.75],
            estimatedBatteryLevel: [0.61, 0.55],
          };
          for (const [field, column] of Object.entries(value.columns) as [string, { values: (number | null)[] }][]) {
            const finite = column.values.filter((v): v is number => v != null && Number.isFinite(v));
            Object.assign(column, {
              elapsedMs: [0, 60000],
              sequence: [0, 1],
              generations: [0, 0],
              values: readings[field] ?? [finite[0] ?? null, finite.at(-1) ?? null],
            });
          }
          if (dense && value.columns.motorLoad) {
            Object.assign(value.columns.motorLoad, {
              elapsedMs: [0, 1000, 2000, 60000],
              sequence: [0, 1, 2, 3],
              generations: [0, 0, 0, 0],
              values: [0, 0.75, 0, 0],
            });
          }
        }
        await route.fulfill({ response, json: value });
      });
      await page.goto(`${endpoint.origin}/#/sessions/session-1`);
      await page.getByRole('img', { name: 'Estimated battery level over elapsed time', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Show/hide the map', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: /^Chart mode:/ }).count(), 0);
      const screenshots = process.env.FLOAT_VIEW_SCREENSHOTS;
      if (screenshots && name === 'chromium') await mkdir(screenshots, { recursive: true });
      const battery = page.locator('[aria-label="Estimated battery level range"]');
      await battery.getByText('61%', { exact: true }).waitFor();
      assert.match(await battery.innerText(), /Min 55%\s+Max 61%/);
      const temperature = page.locator('[aria-label="Temperature range"]');
      await temperature.scrollIntoViewIfNeeded();
      await temperature.getByText('50.0 °C', { exact: true }).waitFor();
      assert.match(await temperature.innerText(), /Min 20\.0 °C\s+Max 50\.0 °C/);
      const load = page.locator('[aria-label="Load range"]');
      await load.scrollIntoViewIfNeeded();
      await load.getByText('75%', { exact: true }).waitFor();
      assert.equal(await load.innerText(), 'Max 75%');
      const remote = page.getByRole('img', { name: 'Remote input over elapsed time', exact: true });
      await remote.scrollIntoViewIfNeeded();
      await remote.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
      const remoteFrame = remote.locator('..').locator('..');
      await remoteFrame.getByText('-100%', { exact: true }).first().waitFor();
      await remoteFrame.getByText('0%', { exact: true }).waitFor();
      await remoteFrame.getByText('100%', { exact: true }).first().waitFor();
      assert.match(await page.locator('[aria-label="Remote input range"]').innerText(), /Min -100%\s+Max 100%/);
      const assertChartLayout = async () => {
        for (const chart of await page.getByRole('img', { name: /over elapsed time$/ }).all()) {
          const bounds = (await chart.boundingBox())!;
          assert.ok(bounds.height >= 200 && bounds.height <= 300, 'charts have readable, bounded vertical space');
          assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize()!.width, 'chart fits the screen');
          const frame = chart.locator('..').locator('..');
          const labels = frame.locator('[aria-hidden="true"]').first();
          assert.ok(
            await labels.evaluate((node) => parseFloat(getComputedStyle(node).fontSize) >= 10),
            'axis labels remain legible on phones'
          );
        }
      };
      await assertChartLayout();
      if (screenshots && name === 'chromium') {
        await mkdir(screenshots, { recursive: true });
        await page
          .getByRole('img', { name: 'Estimated battery level over elapsed time', exact: true })
          .scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${screenshots}/session-battery-mobile.png` });
        await load.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${screenshots}/session-load-mobile.png` });
        await temperature.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${screenshots}/session-ranges-all-lines.png` });
      }
      const motor = page.getByRole('button', { name: /^(Hide|Show) Motor temp line$/ });
      await motor.dispatchEvent('pointerdown', { pointerType: 'mouse', button: 2, isPrimary: true });
      assert.match(await temperature.innerText(), /Min 20\.0 °C\s+Max 50\.0 °C/);
      await motor.tap();
      assert.match(await temperature.innerText(), /Min 25\.0 °C\s+Max 35\.0 °C/);
      if (screenshots && name === 'chromium')
        await page.screenshot({ path: `${screenshots}/session-ranges-motor-hidden.png` });
      await motor.focus();
      await page.keyboard.press('Enter');
      assert.match(await temperature.innerText(), /Min 20\.0 °C\s+Max 50\.0 °C/);
      const batteryLoad = page.getByRole('button', { name: /^(Hide|Show) Battery load line$/ });
      await batteryLoad.tap();
      assert.equal(await load.innerText(), 'Max 60%');
      await page.getByRole('button', { name: /^(Hide|Show) Motor load line$/ }).tap();
      assert.equal(await load.innerText(), 'Max 42%');
      await page.getByRole('button', { name: /^(Hide|Show) Duty cycle line$/ }).tap();
      assert.equal(await load.innerText(), 'Max —');
      await page.getByRole('button', { name: /^(Hide|Show) Duty cycle line$/ }).tap();
      await page.getByRole('button', { name: /^(Hide|Show) Motor load line$/ }).tap();
      await page.getByRole('button', { name: /^(Hide|Show) Battery load line$/ }).tap();
      await page.setViewportSize({ width: 1024, height: 900 });
      await assertChartLayout();
      await temperature.scrollIntoViewIfNeeded();
      await page.locator('[aria-label="IMU range"]').scrollIntoViewIfNeeded();
      await page.locator('[aria-label="IMU range"]').getByText('1.4 deg', { exact: true }).waitFor();
      if (screenshots && name === 'chromium')
        await page.screenshot({ path: `${screenshots}/session-ranges-desktop.png` });
      dense = true;
      await page.setViewportSize({ width: 390, height: 844 });
      const loadChart = page.getByRole('img', { name: 'Load over elapsed time', exact: true, includeHidden: true });
      await loadChart.scrollIntoViewIfNeeded();
      await loadChart.locator('[data-history-band]').waitFor({ state: 'attached' });
      assert.ok(
        await loadChart
          .locator('.telemetry-chart-trace')
          .evaluateAll((nodes) => nodes.some((node) => node.getAttribute('d')?.includes(' C ')))
      );
      assert.equal(await page.getByText(/Smoothed trend/).count(), 0);
      await page.getByRole('button', { name: 'Session actions', exact: true }).tap();
      const smoothing = page.getByRole('switch', { name: 'Smooth charts', exact: true });
      assert.equal(await smoothing.getAttribute('aria-checked'), 'true');
      for (const activation of [
        { button: 2, isPrimary: true },
        { button: 0, isPrimary: false },
      ]) {
        await smoothing.dispatchEvent('pointerdown', { ...activation, pointerId: 42 });
        await smoothing.dispatchEvent('pointerup', { ...activation, pointerId: 42 });
        assert.equal(await smoothing.getAttribute('aria-checked'), 'true');
      }
      await smoothing.tap();
      await smoothing.and(page.locator('[aria-checked="false"]')).waitFor();
      assert.equal(await smoothing.getAttribute('aria-checked'), 'false', 'touch toggles exactly once');
      await loadChart.locator('[data-history-band]').waitFor({ state: 'detached' });
      const rawPaths = await loadChart
        .locator('.telemetry-chart-trace')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('d')!));
      assert.ok(rawPaths.every((path) => !path.includes(' C ')));
      assert.ok(
        rawPaths.some((path) => path.split(' L ').length === 4),
        'all retained spike readings are shown'
      );
      assert.equal(await load.innerText(), 'Max 75%');
      await smoothing.focus();
      await page.keyboard.press('Enter');
      assert.equal(await smoothing.getAttribute('aria-checked'), 'true', 'keyboard toggles exactly once');
      await loadChart.locator('[data-history-band]').waitFor({ state: 'attached' });
      await page.keyboard.press('Escape');
      assert.equal(await load.innerText(), 'Max 75%', 'smoothing keeps the recorded spike in the range label');
      const speed = page.locator('[aria-label="Speed range"]');
      await speed.scrollIntoViewIfNeeded();
      await speed.getByText('32.2 km/h', { exact: true }).waitFor();
      const { settings } = await client.request('state.get', {});
      const mixed = await client.request('settings.update', {
        expectedRevision: settings.revision,
        patch: { unitPreferences: { ...settings.unitPreferences, speed: 'imperial' } },
      });
      await speed.getByText('20.0 mph', { exact: true }).waitFor();
      await temperature.scrollIntoViewIfNeeded();
      await temperature.getByText('50.0 °C', { exact: true }).waitFor();
      assert.match(await temperature.innerText(), /Min 20\.0 °C\s+Max 50\.0 °C/);
      await client.request('settings.update', {
        expectedRevision: mixed.revision,
        patch: { unitPreferences: { ...mixed.unitPreferences, temperature: 'imperial' } },
      });
      await temperature.scrollIntoViewIfNeeded();
      await temperature.getByText('122.0 °F', { exact: true }).waitFor();
      assert.match(await temperature.innerText(), /Min 68\.0 °F\s+Max 122\.0 °F/);

      await loadChart.scrollIntoViewIfNeeded();
      const bounds = (await loadChart.boundingBox())!;
      const revisit = page.waitForRequest((request) => {
        if (!request.url().endsWith('/api/session-data')) return false;
        const body = request.postDataJSON();
        return body.kind === 'series' && body.fields.includes('estimatedBatteryLevel') && body.range.startElapsedMs > 0;
      });
      const zoomRequest = page.waitForRequest((request) => {
        if (!request.url().endsWith('/api/session-data')) return false;
        const body = request.postDataJSON();
        return body.kind === 'series' && body.range.startElapsedMs > 0 && body.range.endElapsedMs < 60000;
      });
      const pointer = (type: string, ratio: number, id = 1) =>
        loadChart.dispatchEvent(type, {
          pointerType: 'touch',
          pointerId: id,
          isPrimary: id === 1,
          button: 0,
          clientX: bounds.x + bounds.width * ratio,
          clientY: bounds.y + bounds.height / 2,
        });
      await pointer('pointerdown', 0.4);
      await pointer('pointerdown', 0.6, 2);
      await pointer('pointermove', 0.2);
      await pointer('pointermove', 0.8, 2);
      await pointer('pointerup', 0.2);
      await pointer('pointerup', 0.8, 2);
      const zoom = await zoomRequest;
      const first = zoom.postDataJSON();
      assert.ok(first.fields.includes('motorLoad'), 'the chart under the pinch is requested first');
      assert.ok(
        !first.fields.includes('estimatedBatteryLevel'),
        'distant charts wait until they approach the viewport'
      );
      assert.ok((await zoom.response())?.ok(), 'the zoomed chart received its series');
      await loadChart.locator('[data-history-band]').waitFor({ state: 'detached' });
      await battery.scrollIntoViewIfNeeded();
      assert.deepEqual((await revisit).postDataJSON().range, first.range, 'scrolling back loads the zoomed range');
    } finally {
      for (const context of browser.contexts()) {
        for (const page of context.pages()) await page.unrouteAll({ behavior: 'ignoreErrors' });
      }
      client.close();
      await browser.close();
      await stopMockServer();
    }
  });
}

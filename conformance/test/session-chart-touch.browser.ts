import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: touch inspection, combined pinch and timeline navigation`, { timeout: 45000 }, async () => {
    const browser = await engine.launch();
    const endpoint = getMockBootstrap(await startMockServer(11002, { safetyDisclaimerAccepted: true }));
    try {
      const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(5000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(endpoint.origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
      const ranges: { startElapsedMs: number; endElapsedMs: number }[] = [];
      page.on('request', (request) => {
        if (!request.url().endsWith('/api/session-data')) return;
        const body = request.postDataJSON();
        if (body.kind === 'series') ranges.push(body.range);
      });
      let holdSeries: Promise<void> | undefined;
      const pitchRanges: typeof ranges = [];
      const spikes = new Map([
        [5000, 51],
        [55000, 77],
      ]);
      await page.route('**/api/session-data', async (route) => {
        const request = route.request().postDataJSON();
        if (request.kind !== 'series') return route.continue();
        const pitch = request.fields.includes('pitchDeg');
        if (!pitch && !request.fields.includes('speedKph')) return route.continue();
        if (pitch) pitchRanges.push(request.range);
        const response = await route.fetch();
        const value = await response.json();
        const { startElapsedMs, endElapsedMs } = request.range;
        const times = Array.from({ length: 61 }, (_, i) => i * 1000).filter(
          (time) => time >= startElapsedMs && time <= endElapsedMs
        );
        Object.assign(pitch ? value.columns.pitchDeg : value.columns.speedKph, {
          elapsedMs: times,
          sequence: times.map((time) => time / 1000),
          generations: times.map(() => 0),
          values: times.map((time) =>
            pitch ? (spikes.get(time) ?? 3) : Math.abs(22 * Math.sin(time / 13000) + 5 * Math.sin(time / 2600))
          ),
        });
        await holdSeries;
        await route.fulfill({ response, json: value });
      });
      await page.goto(endpoint.origin + '/#/sessions/session-1');
      await page.getByRole('button', { name: 'Show/hide the map', exact: true }).tap();
      const chart = page.getByRole('img', { name: 'Speed over elapsed time', exact: true });
      await chart.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
      const timeline = page.getByRole('group', { name: 'Ride timeline' });
      const clear = page.getByRole('button', { name: 'Clear point', exact: true });
      const reset = timeline.getByRole('button', { name: 'Reset zoom', exact: true });
      const guide = chart.locator('..').locator('[data-history-inspection]');
      let box = (await chart.boundingBox())!;
      const touch = (type: string, ratio: number, id = 1) =>
        chart.dispatchEvent(type, {
          pointerType: 'touch',
          pointerId: id,
          isPrimary: id === 1,
          button: 0,
          clientX: box.x + box.width * ratio,
          clientY: box.y + box.height / 2,
        });
      await touch('pointerdown', 0.4, 2);
      await touch('pointerup', 0.4, 2);
      assert.equal(await guide.count(), 0);
      await touch('pointerdown', 0.2);
      await touch('pointermove', 0.4);
      await touch('pointerup', 0.4);
      await touch('pointerleave', 0.4);
      await guide.waitFor({ state: 'attached' });
      assert.ok((await page.locator('[data-history-inspection]').count()) > 1);
      await clear.tap();
      await guide.waitFor({ state: 'detached' });
      await touch('pointerdown', 0.3);
      await touch('pointerdown', 0.7, 2);
      await touch('pointermove', 0.1);
      await touch('lostpointercapture', 0.1);
      await touch('pointerup', 0.7, 2);
      assert.equal(await timeline.count(), 0);
      assert.equal(await guide.count(), 0);

      // Real touchscreen taps exercise pointer capture, release and implicit leave.
      const tap = () => page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height / 2);
      await tap();
      await tap();
      await timeline.waitFor();
      await clear.waitFor();
      await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
      await guide.waitFor({ state: 'attached' });
      const start = timeline.getByRole('slider', { name: 'Range start' });
      const end = timeline.getByRole('slider', { name: 'Range end' });
      const windowSlider = timeline.getByRole('slider', { name: 'Visible window' });
      const value = async (slider: typeof start) => Number(await slider.getAttribute('aria-valuenow'));
      const a = await value(start);
      assert.ok(Math.abs(a - 12000) < 300);
      assert.equal((await value(end)) - a, 30000);
      assert.equal(await timeline.locator('svg path').count(), 0);
      assert.ok((await timeline.locator('svg line').count()) > 2);
      for (const label of ['0:00', '0:30', '1:00']) await timeline.getByText(label, { exact: true }).waitFor();
      const menu = page.getByRole('button', { name: 'Session actions', exact: true });
      await menu.tap();
      await timeline.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      await timeline.waitFor();
      await page.locator('[data-action-scroll]').waitFor({ state: 'hidden' });
      const screenshots = process.env.FLOAT_VIEW_SCREENSHOTS;
      if (screenshots) {
        await mkdir(screenshots, { recursive: true });
        await page.screenshot({ path: screenshots + '/timeline-' + name + '.png' });
      }
      const trackBeforeClear = await timeline.locator('svg').boundingBox();
      const clearBox = (await clear.boundingBox())!;
      const resetBox = (await reset.boundingBox())!;
      assert.ok(clearBox.height >= 44 && resetBox.height >= 44);
      assert.equal(clearBox.y + clearBox.height / 2, resetBox.y + resetBox.height / 2);
      assert.ok(clearBox.x + clearBox.width < resetBox.x);
      await clear.tap();
      await guide.waitFor({ state: 'detached' });
      assert.equal(await clear.count(), 0);
      assert.equal(await value(start), a);
      assert.equal(await value(end), a + 30000);
      assert.deepEqual(await timeline.locator('svg').boundingBox(), trackBeforeClear);
      box = (await chart.boundingBox())!;
      await tap();
      const pinnedTooltip = chart.locator('..').getByRole('status');
      await pinnedTooltip.waitFor();
      await touch('pointerdown', 0.3);
      await touch('pointerdown', 0.7, 2);
      await touch('pointermove', 0.2);
      await touch('pointermove', 1, 2);
      const nextFrame = () =>
        page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
      await nextFrame();
      const traces = chart.locator('[data-history-traces]');
      const traceWidth = () => traces.locator('svg').evaluate((svg) => (svg as SVGSVGElement).viewBox.baseVal.width);
      assert.ok(Math.abs((await traceWidth()) - 160) < 2);
      assert.deepEqual(await chart.boundingBox(), box, 'the gesture target stays stationary');
      assert.ok(Math.abs((await value(start)) - a - 6000) < 300);
      assert.ok(Math.abs((await value(end)) - (await value(start)) - 15000) < 300);
      assert.ok(
        ranges.every((range) => range.startElapsedMs === 0 || range.startElapsedMs === a),
        'pinching inside loaded detail does not fetch'
      );
      // The slow response must not blank the plot or shift the page on release.
      let resume!: () => void;
      holdSeries = new Promise<void>((resolve) => (resume = resolve));
      const beforeRelease = await chart.screenshot();
      const reading = await pinnedTooltip.innerText();
      try {
        await touch('pointerup', 1, 2);
        await touch('pointerup', 0.2);
        await nextFrame();
        assert.deepEqual(await chart.boundingBox(), box);
        assert.deepEqual(await chart.screenshot(), beforeRelease);
        assert.equal(await pinnedTooltip.innerText(), reading);
      } finally {
        resume();
        holdSeries = undefined;
      }
      await traces.locator('svg[viewBox="0 0 320 96"]').waitFor({ state: 'attached' });
      assert.ok(
        Math.abs((await value(start)) - a - 6000) < 300,
        JSON.stringify({ a, start: await value(start), end: await value(end), ranges })
      );
      assert.ok(Math.abs((await value(end)) - (await value(start)) - 15000) < 300);
      await clear.tap();
      assert.equal(await guide.count(), 0);
      // The overview was loaded with smoothing enabled. Changing it while
      // zoomed should also update the preview beyond the detail window.
      const toggleSmoothing = async () => {
        await menu.tap();
        await page.getByRole('switch', { name: 'Smooth charts', exact: true }).tap();
        await page.getByRole('button', { name: 'Done', exact: true }).tap();
        await page.locator('[data-action-scroll]').waitFor({ state: 'hidden' });
      };
      await toggleSmoothing();
      // Both fingers move together. Discarding this preview must restore the previous window.
      await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
      const settled = [await value(start), await value(end)];
      box = (await chart.boundingBox())!;
      holdSeries = new Promise<void>((resolve) => (resume = resolve));
      await touch('pointerdown', 0.3);
      await touch('pointerdown', 0.7, 2);
      await touch('pointermove', 0.2);
      await touch('pointermove', 0.6, 2);
      await nextFrame();
      for (const [i, slider] of [start, end].entries()) {
        assert.ok(Math.abs((await value(slider)) - settled[i]! - 1500) < 150);
      }
      // The rightmost tenth is outside the previous request. The reduced
      // overview should paint the speed trace there while the fingers move.
      const edgeColumns = await page.evaluate(
        async (png) => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + png;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          const { data, width, height } = ctx.getImageData(Math.floor(image.width * 0.92), 0, 16, image.height);
          const columns = new Set<number>();
          for (let i = 0; i < width * height; i++) {
            if (data[4 * i + 1]! - data[4 * i]! > 24) columns.add(i % width);
          }
          return columns.size;
        },
        (await chart.screenshot()).toString('base64')
      );
      assert.ok(edgeColumns >= 12, 'speed trace continues into newly exposed time');
      resume();
      holdSeries = undefined;
      // Padded detail replaces the overview with both fingers still down.
      await page.waitForFunction(() => {
        const svg = document.querySelector<SVGSVGElement>(
          '[aria-label="Speed over elapsed time"] [data-history-traces] svg'
        );
        return svg && Math.abs(svg.viewBox.baseVal.width - 160) < 1;
      });
      await touch('pointercancel', 0.6, 2);
      await touch('pointerup', 0.2);
      await nextFrame();
      assert.equal(await traces.locator('svg').getAttribute('viewBox'), '0 0 320 96');
      assert.deepEqual([await value(start), await value(end)], settled);

      // This group has no full-ride fallback. Find spikes on both sides of
      // the original window in a single drag, then restore it by cancelling.
      const imu = page.getByRole('img', { name: 'IMU over elapsed time', exact: true });
      await imu.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      const imuRange = page.locator('[aria-label="IMU range"] span').filter({ hasText: 'Max' });
      await imuRange.getByText('3.0 deg', { exact: true }).waitFor();
      assert.deepEqual(pitchRanges, [{ startElapsedMs: settled[0], endElapsedMs: settled[1] }]);
      const beginDrag = async (slider: typeof start) => {
        const rect = (await slider.boundingBox())!;
        const send = (type: string, dx: number) =>
          slider.dispatchEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            button: 0,
            isPrimary: true,
            clientX: rect.x + rect.width / 2 + dx,
            clientY: rect.y + rect.height / 2,
          });
        await send('pointerdown', 0);
        return send;
      };
      const drag = async (slider: typeof start, dx: number, cancel = false) => {
        const send = await beginDrag(slider);
        await send('pointermove', dx);
        await send(cancel ? 'pointercancel' : 'pointerup', dx);
      };
      const windowWidth = (await windowSlider.boundingBox())!.width;
      const slide = await beginDrag(windowSlider);
      for (let i = 0; i < 14; i++) {
        await slide('pointermove', windowWidth * (-1.2 + i * 0.01));
        await nextFrame();
      }
      await imuRange.getByText('51.0 deg', { exact: true }).waitFor();
      await slide('pointermove', windowWidth * 2);
      await imuRange.getByText('77.0 deg', { exact: true }).waitFor();
      assert.equal(pitchRanges.length, 3, 'one read per exposed window');
      await slide('pointercancel', windowWidth * 2);
      await imuRange.getByText('3.0 deg', { exact: true }).waitFor();
      assert.deepEqual([await value(start), await value(end)], settled);

      // Release on a spike and hold the exact range response. The preview
      // must stay painted until the settled request takes over.
      const moveBack = await beginDrag(windowSlider);
      await moveBack('pointermove', -windowWidth);
      await imuRange.getByText('51.0 deg', { exact: true }).waitFor();
      const beforeCommit = await imu.screenshot();
      holdSeries = new Promise<void>((resolve) => (resume = resolve));
      try {
        await moveBack('pointerup', -windowWidth);
        await nextFrame();
        assert.deepEqual(await imu.screenshot(), beforeCommit);
      } finally {
        resume();
        holdSeries = undefined;
      }
      await imu.locator('[data-history-traces] svg[viewBox="0 0 320 96"]').waitFor({ state: 'attached' });
      assert.deepEqual(pitchRanges.at(-1), { startElapsedMs: await value(start), endElapsedMs: await value(end) });
      await chart.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      // Return to the middle so the track remains clear of the start handle.
      await drag(windowSlider, windowWidth);
      assert.deepEqual([await value(start), await value(end)], settled);
      const oldStart = await value(start),
        oldEnd = await value(end);
      await drag(start, -12, true);
      assert.equal(await value(start), oldStart);
      await drag(start, -12);
      assert.ok((await value(start)) < oldStart);
      assert.equal(await value(end), oldEnd);
      await drag(end, 14);
      assert.ok((await value(end)) > oldEnd);
      const span = (await value(end)) - (await value(start));
      await drag(windowSlider, 20);
      assert.ok((await value(start)) > oldStart);
      assert.equal((await value(end)) - (await value(start)), span);
      const track = (await timeline.locator('svg').boundingBox())!;
      await page.touchscreen.tap(track.x + 3, track.y + 10);
      assert.equal(await value(start), 0);
      assert.equal(await value(end), span);
      await start.focus();
      await page.keyboard.press('ArrowRight');
      assert.ok((await value(start)) > 0);
      assert.equal(await value(end), span);
      await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
      box = (await chart.boundingBox())!;
      await tap();
      await guide.waitFor({ state: 'attached' });
      await reset.tap();
      await timeline.waitFor({ state: 'detached' });
      await guide.waitFor({ state: 'attached' });
      await clear.press('Enter');
      await guide.waitFor({ state: 'detached' });

      // At phone width 30 seconds shows individual samples, but counting
      // the extra time fetched on either side would turn smoothing back on.
      await toggleSmoothing();
      await chart.evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await traces.locator('[data-history-band]').waitFor({ state: 'attached' });
      await chart.press('Shift+Equal');
      await traces.locator('[data-history-band]').waitFor({ state: 'detached' });
      await traces.locator('svg[viewBox="0 0 320 96"]').waitFor({ state: 'attached' });
      const pan = await beginDrag(windowSlider);
      const dx = (await windowSlider.boundingBox())!.width / 4;
      holdSeries = new Promise<void>((resolve) => (resume = resolve));
      try {
        await pan('pointermove', dx);
        await traces.locator('rect').waitFor({ state: 'attached' });
        assert.equal(await chart.locator('[data-history-band]').count(), 0, 'the exposed edge stays unsmoothed');
      } finally {
        resume();
        holdSeries = undefined;
      }
      await traces.locator('rect').waitFor({ state: 'detached' });
      assert.equal(await traces.locator('[data-history-band]').count(), 0, 'panning keeps the retained line');
      const labels = chart.locator('../..').locator('[aria-hidden="true"]').first();
      const previewLabels = await labels.textContent();
      await pan('pointerup', dx);
      await traces.locator('svg[viewBox="0 0 320 96"]').waitFor({ state: 'attached' });
      assert.equal(await labels.textContent(), previewLabels, 'offscreen padding does not change the scale');
      await reset.tap();
      await timeline.waitFor({ state: 'detached' });

      // Zoom until the true range is narrower than one pixel on the ruler.
      await chart.focus();
      for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+Equal');
      const narrowStart = await value(start);
      const narrowSpan = (await value(end)) - narrowStart;
      assert.ok(narrowSpan * track.width < 60000);
      const grip = (await windowSlider.boundingBox())!;
      assert.ok(grip.width >= 44 && grip.height >= 44);
      await drag(windowSlider, grip.width / 2);
      assert.ok(Math.abs((await value(start)) - narrowStart - narrowSpan / 2) <= 1);
      assert.equal((await value(end)) - (await value(start)), narrowSpan);
      for (const key of ['Home', 'End']) {
        await windowSlider.press(key);
        for (const slider of [start, windowSlider, end]) {
          const rect = (await slider.boundingBox())!;
          assert.ok(rect.x >= 0 && rect.x + rect.width <= 390);
          assert.ok(
            await slider.evaluate((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
            }),
            'each slider remains independently reachable at the session edges'
          );
        }
      }
      await start.press('End');
      assert.equal(await value(start), 59999);
      assert.equal(await start.getAttribute('aria-valuetext'), '59.999s');
      assert.equal(await end.getAttribute('aria-valuetext'), '1m');
      for (const label of ['0:59.999', '1:00.000']) await timeline.getByText(label, { exact: true }).waitFor();
      await reset.tap();
      await timeline.waitFor({ state: 'detached' });
      if (name === 'chromium') {
        // A real two-contact gesture also goes through the browser's native scroll arbitration.
        await chart.locator('.telemetry-chart-trace').first().waitFor({ state: 'attached' });
        await chart.evaluate((node) => node.scrollIntoView({ block: 'center' }));
        const b = (await chart.boundingBox())!;
        const input = await page.context().newCDPSession(page);
        const contacts = (left: number, right: number) =>
          [left, right].map((ratio, id) => ({ id, x: b.x + b.width * ratio, y: b.y + b.height / 2 }));
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: contacts(0.35, 0.65) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: contacts(0.2, 0.8) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await input.detach();
        await timeline.waitFor();
        assert.ok(Math.abs((await value(start)) - 15000) < 300);
        assert.ok(Math.abs((await value(end)) - 45000) < 300);
      }
      assert.deepEqual(errors, []);
    } finally {
      for (const page of browser.contexts().flatMap((context) => context.pages()))
        await page.unrouteAll({ behavior: 'ignoreErrors' });
      await browser.close();
      await stopMockServer();
    }
  });
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(name + ' reviews a mid-ride tune after library deletion', { timeout: 45000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    let browser: Awaited<ReturnType<typeof engine.launch>> | undefined;
    try {
      browser = await engine.launch();
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scanned = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', {
        deviceId: scanned.discoveredDevices[0]!.deviceId,
        trackingMode: 'saved',
      });
      const ready = await client.waitForState((s) => s.activeConnection?.latestSample?.rideState === 'riding');
      const sessionId = ready.activeConnection!.activeSession!.sessionId;
      const current = await client.request('refloat.configuration.read', { source: 'current' });
      const tune = await client.request('refloat.tune.create', {
        name: 'Test',
        description: null,
        identity: current.identity,
        sourceRevision: current.revision,
        values: {
          'leds.on': { type: 'boolean', value: false },
          'leds.headlights_on': current.values['leds.headlights_on']!,
        },
      });
      await client.request('refloat.tune.apply', {
        tuneId: tune.tuneId,
        expectedRevision: tune.revision,
        baseRevision: current.revision,
      });
      await client.request('refloat.tune.delete', { tuneId: tune.tuneId, expectedRevision: tune.revision });
      await client.request('device.disconnect', {});
      assert.equal((await client.request('session.get', { sessionId })).tuneCount, 2);
      const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route(endpoint.origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.goto(endpoint.origin + '/#/sessions/' + sessionId);
      const section = page.getByRole('region', { name: 'Tune history' });
      const first = section.getByRole('button', { name: /First recorded tune/ });
      const change = section.getByRole('button', { name: /1 setting changed/ });
      await first.click({ button: 'right' });
      assert.equal(await first.getAttribute('aria-expanded'), 'false');
      await first.focus();
      await page.keyboard.press('Enter');
      assert.equal(await section.getByRole('cell', { name: 'On', exact: true }).count(), 2);
      if (name === 'webkit') await change.tap();
      else await change.click();
      await section.getByRole('columnheader', { name: 'Before' }).waitFor();
      assert.deepEqual(await section.getByRole('cell').allTextContents(), ['On', 'Off']);
      const marker = page.getByRole('button', { name: /Inspect tune at/ }).first();
      // On iPhone, focusing the entry alone can leave it below the viewport.
      await first.evaluate((entry) => {
        entry.focus = () => HTMLElement.prototype.focus.call(entry, { preventScroll: true });
      });
      if (name === 'webkit') await marker.tap();
      else await marker.click();
      await section.getByRole('columnheader', { name: 'Value' }).waitFor();
      assert.ok(await first.evaluate((entry) => document.activeElement === entry), 'the selected tune has focus');
      for (const target of [first, section.getByRole('cell').first()]) {
        assert.ok(
          await target.evaluate((element) => {
            const { top, left, width, height } = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          }),
          'the selected tune and its first value are visible'
        );
      }
      await page.goto(endpoint.origin + '/#/sessions/session-1');
      await section.getByText('Not recorded', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      client.close();
      await browser?.close();
      await stopMockServer();
    }
  });
}

import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: search live values and select with touch or keyboard`, { timeout: 30_000 }, async () => {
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
      await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(5000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let saves = 0;
      let rejectSelection = false;
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const message = JSON.parse(String(raw));
          if (message.method === 'boardProfile.update' && message.params?.patch?.liveWidgetSlots) {
            saves++;
            if (rejectSelection) {
              socket.send(
                JSON.stringify({ id: message.id, error: { code: 'invalid_request', message: 'Test save failure' } })
              );
              return;
            }
          }
          server.send(raw);
        });
        server.onMessage((raw) => socket.send(raw));
      });
      await page.goto(`${endpoint.origin}/#/live`);
      const firstBox = page.getByRole('button', { name: 'Choose value for box 1: Empty', exact: true });
      await firstBox.focus();
      await page.keyboard.press('Enter');
      const picker = page.getByRole('dialog', { name: 'Choose a value' });
      const search = picker.getByRole('searchbox', { name: 'Search values', exact: true });
      await search.waitFor();
      for (const name of ['Save ride marker', 'Speed and load', 'Battery panel', 'Temperatures', 'Footpads']) {
        assert.equal(await picker.getByRole('button', { name, exact: true }).count(), 0);
      }
      for (const name of ['Empty', 'Current Tune', 'Light / dark mode', 'Headlights', 'LEDs']) {
        assert.equal(await picker.getByRole('button', { name, exact: true }).count(), 1);
      }
      assert.doesNotMatch(await picker.innerText(), /1 × 1/);
      const previews = picker.locator('button > [inert]');
      await previews.first().waitFor();
      const offCentre = await previews.evaluateAll((tiles) =>
        tiles.flatMap((tile) => {
          const bounds = tile.getBoundingClientRect();
          const children = Array.from(tile.children, (child) => child.getBoundingClientRect());
          const dx =
            (Math.min(...children.map((c) => c.left)) +
              Math.max(...children.map((c) => c.right)) -
              bounds.left -
              bounds.right) /
            2;
          const dy =
            (Math.min(...children.map((c) => c.top)) +
              Math.max(...children.map((c) => c.bottom)) -
              bounds.top -
              bounds.bottom) /
            2;
          return Math.abs(dx) > 1 || Math.abs(dy) > 1 ? [tile.textContent] : [];
        })
      );
      assert.deepEqual(offCentre, []);
      const choiceCount = await picker.getByRole('button').count();
      await search.fill('  BaTtErY  ');
      assert.ok((await picker.getByRole('button').count()) < choiceCount);
      assert.equal(await picker.getByRole('button', { name: 'Battery current', exact: true }).count(), 1);
      assert.equal(await picker.getByRole('button', { name: 'Speed', exact: true }).count(), 0);
      await search.fill('battery');
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.waitForFunction((theme) => document.documentElement.dataset.theme === theme, theme);
        if (process.env.SCREENSHOT_DIR) {
          await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
          await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/picker-${name}-${theme}.png` });
        }
      }
      if (process.env.SCREENSHOT_DIR) {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/picker-${name}-desktop.png` });
        await page.setViewportSize({ width: 390, height: 844 });
      }
      await search.fill('no such value');
      await picker.getByRole('status').filter({ hasText: 'No matching values.' }).waitFor();
      assert.equal(await picker.getByRole('button').count(), 1);
      await search.fill('');
      assert.equal(await picker.getByRole('button').count(), choiceCount);
      await search.fill('headlights');
      assert.equal(await picker.getByRole('button', { name: 'Headlights', exact: true }).count(), 1);
      assert.equal(saves, 0, 'filtering never saves a selection');
      await picker.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await picker.waitFor({ state: 'hidden' });
      await firstBox.focus();
      await page.keyboard.press('Enter');
      assert.equal(await search.inputValue(), '', 'reopening clears the search');
      await search.fill('pack voltage');
      const voltage = picker.getByRole('button', { name: 'Pack voltage', exact: true });
      await voltage.click({ button: 'right' });
      assert.equal(saves, 0, 'secondary input never selects a result');
      rejectSelection = true;
      await voltage.tap();
      await picker.getByRole('alert').filter({ hasText: 'Test save failure' }).waitFor();
      assert.equal(await search.inputValue(), 'pack voltage', 'failed saves retain the search');
      rejectSelection = false;
      await voltage.tap();
      await picker.waitFor({ state: 'hidden' });
      assert.equal(saves, 2, 'one request per touch activation');
      const voltageBox = page.getByRole('button', { name: 'Choose value for box 1: Pack voltage', exact: true });
      await voltageBox.focus();
      await page.keyboard.press('Enter');
      await search.fill('  voltage CHARGING ');
      assert.equal(await picker.getByRole('button').count(), 2, 'search matches every word in any order');
      await picker.getByRole('button', { name: 'Charging voltage', exact: true }).focus();
      await page.keyboard.press('Enter');
      await picker.waitFor({ state: 'hidden' });
      assert.equal(saves, 3, 'one request per keyboard activation');
      assert.equal((await client.request('state.get', {})).activeConnection!.liveWidgetSlots[0], 'chargingVoltageV');
      for (const [title, field] of [
        ['Net watt-hours', 'wattHoursNetWh'],
        ['Net amp-hours', 'ampHoursNetAh'],
      ] as const) {
        await page.getByRole('button', { name: /Choose value for box 1:/ }).focus();
        await page.keyboard.press('Enter');
        await search.fill(title);
        await picker.getByRole('button', { name: title, exact: true }).tap();
        await picker.waitFor({ state: 'hidden' });
        assert.equal((await client.request('state.get', {})).activeConnection!.liveWidgetSlots[0], field);
        await page.reload();
        await page.getByRole('button', { name: `Choose value for box 1: ${title}`, exact: true }).waitFor();
      }
      assert.equal(saves, 5, 'each net selection saves once and survives reload');
      const savedDeviceId = (await client.request('state.get', {})).activeConnection!.savedDeviceId!;
      let profile = await client.request('boardProfile.get', { savedDeviceId });
      await page.setViewportSize({ width: 320, height: 568 });
      for (const [field, title] of [
        ['currentTune', 'Current Tune'],
        ['headlights', 'Headlights'],
        ['motorTempC', 'Motor temperature'],
        ['highestTempC', 'Highest temperature'],
        ['bmsHighestCellTempC', 'Battery temperature'],
        ['wattHoursChargedWh', 'Watt-hours charged'],
      ] as const) {
        profile = await client.request('boardProfile.update', {
          savedDeviceId,
          expectedRevision: profile.revision,
          patch: { liveWidgetSlots: ['currentTune', 'powerW', 'themeToggle', 'headlights', field] },
        });
        const centre = page.locator('.gauge-centre').getByRole('group', { name: title, exact: true });
        await centre.waitFor();
        if (field === 'currentTune') assert.equal(await centre.locator('.live-widget-title').textContent(), 'Tune');
        const overflow = await page.locator('.live-value-button').evaluateAll((buttons) =>
          buttons
            .filter((button) => {
              const box = button.getBoundingClientRect();
              const content = button.querySelector('[role="group"]')!.getBoundingClientRect();
              return (
                content.top < box.top || content.bottom > box.bottom || button.scrollWidth > button.clientWidth + 1
              );
            })
            .map((button) => button.textContent)
        );
        assert.deepEqual(overflow, [], title);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await client.request('boardProfile.update', {
        savedDeviceId,
        expectedRevision: profile.revision,
        patch: {
          lastLiveView: 'custom',
          customDashboard: {
            version: 1,
            widgets: [
              { id: 'net-wh', kind: 'reading', field: 'wattHoursNetWh', presentation: 'number', size: 'compact' },
              { id: 'net-ah', kind: 'reading', field: 'ampHoursNetAh', presentation: 'number', size: 'compact' },
            ],
          },
        },
      });
      await page.reload();
      await page.getByRole('button', { name: 'Board actions', exact: true }).click();
      await page.getByRole('button', { name: 'Custom View', exact: true }).click();
      const custom = page.getByRole('region', { name: 'Custom dashboard', exact: true });
      await custom.getByText('Wh net', { exact: true }).waitFor();
      await custom.getByText('Ah net', { exact: true }).waitFor();
      assert.match(await custom.locator('[data-dashboard-widget="net-wh"]').innerText(), /693\.0\s*Wh/);
      assert.match(await custom.locator('[data-dashboard-widget="net-ah"]').innerText(), /15\.70\s*Ah/);
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      client.close();
      await stopMockServer();
    }
  });
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';
const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: named battery setup preserves drafts and atomic selections`, { timeout: 60_000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scanned = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', {
        deviceId: scanned.discoveredDevices[0]!.deviceId,
        trackingMode: 'saved',
      });
      const ready = await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const id = ready.activeConnection!.savedDeviceId!;
      const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
      page.setDefaultTimeout(5000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      const patches: Record<string, unknown>[] = [];
      const errors: string[] = [];
      let reject = false;
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const m = JSON.parse(String(raw));
          if (m.method === 'boardProfile.update') {
            patches.push(m.params.patch);
            if (reject) {
              socket.send(
                JSON.stringify({ id: m.id, error: { code: 'invalid_request', message: 'Preset save failed' } })
              );
              return;
            }
          }
          server.send(raw);
        });
        server.onMessage((raw) => socket.send(raw));
      });
      const saved = async (predicate: (v: Record<string, unknown>) => boolean) => {
        for (let i = 0; i < 100; i++) {
          const p = await client.request('boardProfile.get', { savedDeviceId: id });
          if (predicate(p.values)) return p;
          await page.waitForTimeout(30);
        }
        assert.fail('Profile was not saved');
      };
      await page.goto(`${endpoint.origin}/#/live`);
      await page.getByRole('button', { name: 'Battery setup required', exact: true }).tap();
      const dialog = page.getByRole('dialog');
      const basic = page.getByRole('button', { name: 'Basic', exact: true });
      const advanced = page.getByRole('button', { name: 'Advanced', exact: true });
      const picker = dialog.getByRole('button', { name: /^Battery: / });
      const search = dialog.getByRole('searchbox', { name: 'Search battery presets' });
      const choose = async (label: string, query: string) => {
        await picker.tap();
        await search.fill(query);
        await dialog.getByRole('button', { name: label, exact: true }).tap();
      };
      await picker.waitFor();
      assert.equal(await basic.getAttribute('aria-pressed'), 'true');
      await advanced.click({ button: 'right' });
      assert.equal(await basic.getAttribute('aria-pressed'), 'true');
      await advanced.evaluate((el) =>
        el.addEventListener(
          'pointerdown',
          (e) => el.setAttribute('data-pointer', String((e as PointerEvent).pointerId)),
          { once: true }
        )
      );
      await advanced.hover();
      await page.mouse.down();
      await advanced.dispatchEvent('pointercancel', { pointerId: Number(await advanced.getAttribute('data-pointer')) });
      await page.mouse.up();
      assert.equal(await basic.getAttribute('aria-pressed'), 'true');
      await advanced.focus();
      await page.keyboard.press('Enter');
      const series = page.getByLabel('Battery series cells (S)', { exact: true });
      await series.fill('99');
      const before = patches.length;
      await basic.tap();
      await advanced.tap();
      await series.waitFor().catch(async (e) => {
        console.error(await page.locator('body').innerText(), errors);
        throw e;
      });
      assert.equal(await series.inputValue(), '99');
      assert.equal(patches.length, before);
      await series.fill('18');
      await basic.tap();
      assert.equal(patches.length, before);
      await picker.focus();
      await picker.press('Enter');
      assert.equal(await search.evaluate((el) => document.activeElement === el), true);
      assert.equal(await dialog.getByRole('group', { name: 'Floatwheel', exact: true }).count(), 1);
      const garage = dialog.getByRole('group', { name: 'The Board Garage', exact: true });
      const stickyHeading = await garage.evaluate((group) => {
        const list = group.parentElement!;
        const heading = group.firstElementChild!;
        const row = group.querySelector('button')!;
        const listTop = list.getBoundingClientRect().top;
        list.scrollTop += group.getBoundingClientRect().top - listTop + row.offsetHeight * 3;
        const bounds = list.getBoundingClientRect();
        const y = bounds.top + 1;
        const samplePositions = [1, list.clientWidth / 2, list.clientWidth - 1];
        return {
          top: heading.getBoundingClientRect().top - bounds.top,
          coversTopEdge: samplePositions.every((x) => heading.contains(document.elementFromPoint(bounds.left + x, y))),
        };
      });
      assert.ok(Math.abs(stickyHeading.top) < 1, `heading starts ${stickyHeading.top}px below the top of the list`);
      assert.equal(stickyHeading.coversTopEdge, true, 'heading covers preset rows across the top of the list');
      await search.fill('Board Garage 19 S 2 P RS50');
      const rs50Row = dialog.getByRole('button', { name: '19s2p (Reliance RS50)', exact: true });
      await rs50Row.waitFor();
      assert.match(await rs50Row.innerText(), /19S2P.*10 Ah nominal/s);
      assert.equal(await dialog.getByRole('group', { name: 'Floatwheel', exact: true }).count(), 0);
      await rs50Row.click({ button: 'right' });
      assert.equal(patches.length, before);
      await search.fill('unlisted example');
      await dialog.getByRole('status').filter({ hasText: 'No matching batteries' }).waitFor();
      await dialog.getByRole('button', { name: 'Custom / not listed', exact: true }).waitFor();
      await search.press('Escape');
      await search.waitFor({ state: 'hidden' });
      assert.equal(await picker.evaluate((el) => document.activeElement === el), true);
      assert.equal(patches.length, before);
      reject = true;
      await choose('ADV2 (Samsung 50S)', 'adv2');
      await dialog.getByRole('alert').filter({ hasText: 'Preset save failed' }).waitFor();
      assert.equal((await client.request('boardProfile.get', { savedDeviceId: id })).values.batteryPresetId, undefined);
      reject = false;
      // Select a known curve and then a generic mapping. Each request contains only identity.
      await choose('ADV2 (Samsung 50S)', 'adv2');
      await choose('CHI-VE XR 18.2 (Molicel P50B)', 'chi 18.2 p50b');
      await saved((v) => v.batteryPresetId === 'chi-chi-ve-xr-18-2-molicel-p50b');
      assert.ok(patches.every((p) => Object.keys(p).length === 1 && 'batteryPresetId' in p));
      assert.ok(!/generic|approximation/i.test(await dialog.innerText()));
      await client.waitForState((s) => s.activeConnection?.batteryEstimate.level != null);
      await page.getByRole('button', { name: 'Battery setup required', exact: true }).waitFor({ state: 'hidden' });
      await advanced.tap();
      assert.equal(await page.getByLabel('Battery cell profile', { exact: true }).inputValue(), 'generic-linear');
      const capacity = page.getByLabel('Pack capacity (Ah, optional)', { exact: true });
      assert.equal(await capacity.inputValue(), '10');
      await capacity.fill('8.7');
      await capacity.press('Tab');
      await saved((v) => v.batteryCapacityAh === 8.7);
      await basic.tap();
      assert.match(await page.getByLabel('Battery configuration summary').innerText(), /8.7 Ah/);
      await advanced.tap();
      await capacity.fill('');
      await capacity.press('Tab');
      await saved((v) => v.batteryCapacityAh === null);
      await basic.tap();
      assert.match(await page.getByLabel('Battery configuration summary').innerText(), /Capacity not set/);
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await page.reload();
      await page.getByRole('button', { name: 'Board actions', exact: true }).click();
      await page.getByRole('button', { name: 'Configure board', exact: true }).click();
      await picker.waitFor();
      assert.equal(await picker.innerText(), 'CHI-VE XR 18.2 (Molicel P50B)');
      await advanced.tap();
      assert.equal(await capacity.inputValue(), '');
      await page.getByRole('button', { name: 'Reset to battery defaults', exact: true }).tap();
      await saved((v) => v.batteryCapacityAh === 10);
      assert.equal(await capacity.inputValue(), '10');
      await series.fill('19');
      await series.press('Tab');
      await saved((v) => v.seriesCount === 19 && v.batteryCapacityAh === null && v.batteryPresetId === null);
      assert.equal(await capacity.inputValue(), '');
      await basic.tap();
      assert.equal(await picker.innerText(), 'Custom / not listed');
      const customBefore = patches.length;
      await choose('Custom / not listed', 'unlisted example');
      await series.waitFor();
      assert.equal(patches.length, customBefore);
      // Closing from Basic flushes a valid draft that mode switching deliberately did not save.
      await series.fill('18');
      await basic.tap();
      assert.equal((await client.request('boardProfile.get', { savedDeviceId: id })).values.seriesCount, 19);
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await saved((v) => v.seriesCount === 18);
      await page.getByRole('button', { name: 'Board actions', exact: true }).click();
      await page.getByRole('button', { name: 'Configure board', exact: true }).click();
      await advanced.tap();
      const cell = page.getByLabel('Battery cell profile', { exact: true });
      await cell.selectOption({ label: 'Reliance RS50' });
      const rs50 = await saved((v) => v.batteryCellProfileId === 'reliance-rs50');
      const estimated = await client.waitForState(
        (s) =>
          s.activeConnection?.batteryEstimate.profileRevision === rs50.revision &&
          s.activeConnection.batteryEstimate.level != null
      );
      assert.equal(estimated.activeConnection!.batteryEstimate.mode, 'voltage_only');
      await basic.tap();
      await picker.tap();
      await search.fill('19s2p rs50');
      const beforeRs50Preset = patches.length;
      await rs50Row.focus();
      await rs50Row.press('Enter');
      const preset = await saved((v) => v.batteryPresetId === 'the-board-garage-19s2p-reliance-rs50');
      assert.equal(patches.length, beforeRs50Preset + 1);
      assert.equal(preset.values.seriesCount, 19);
      assert.equal(preset.values.parallelCount, 2);
      assert.equal(preset.values.batteryCapacityAh, 10);
      assert.equal(preset.values.batteryCellProfileId, 'reliance-rs50');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

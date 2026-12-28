import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { permissionInventory } from '../../frontend/backend-mock/permissions.ts';
import { ConformanceClient } from '../src/client.ts';
const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: announcement settings and guarded activation`, { timeout: 60_000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce' });
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      const requests: string[] = [];
      const recovery: unknown[] = [];
      const rows = permissionInventory('android33');
      rows.find((row) => row.permission === 'notifications')!.status = 'denied';
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const request = JSON.parse(String(raw));
          if (request.method === 'permissions.recover') {
            recovery.push(request.params);
            socket.send(JSON.stringify({ id: request.id, result: rows }));
          } else server.send(raw);
        });
        server.onMessage((raw) => {
          const msg = JSON.parse(String(raw));
          const state = msg.event === 'state.changed' ? msg.data : msg.result;
          if (state?.permissions) state.permissions = rows;
          socket.send(JSON.stringify(msg));
        });
      });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('websocket', (socket) =>
        socket.on('framesent', (frame) => {
          try {
            requests.push(JSON.parse(String(frame.payload)).method);
          } catch {}
        })
      );
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.goto(`${endpoint.origin}/#/settings/announcements`);
      const speed = page
        .getByRole('group', { name: 'Speed', exact: true })
        .getByRole('button', { name: 'On', exact: true });
      await speed.waitFor();
      await speed.click({ button: 'right' });
      assert.equal(await speed.getAttribute('aria-pressed'), 'false');
      await speed.tap();
      await client.waitForState((s) => s.settings.announcements.speedEnabled);
      await page
        .getByRole('group', { name: 'Load', exact: true })
        .getByRole('button', { name: 'On', exact: true })
        .focus();
      await page.keyboard.press('Enter');
      await client.waitForState((s) => s.settings.announcements.loadEnabled);
      await page.getByLabel('Repeat every (seconds)', { exact: true }).fill('1');
      await page.getByRole('slider', { name: 'Announcement volume', exact: true }).focus();
      await page.keyboard.press('Home');
      await page.getByRole('slider', { name: 'Announcement volume', exact: true }).blur();
      await client.waitForState(
        (s) => s.settings.announcements.volumePercent === 0 && s.settings.announcements.repeatIntervalSeconds === 1
      );
      assert.equal(await page.getByRole('button', { name: 'Save announcements', exact: true }).count(), 0);
      const state = await client.request('state.get', {});
      assert.equal(state.settings.announcements.speedEnabled, true);
      assert.equal(state.settings.announcements.loadEnabled, true);
      assert.equal(state.settings.announcements.volumePercent, 0);
      assert.equal(requests.filter((x) => x === 'settings.update').length, 4);
      const notifications = page.getByRole('group', { name: 'Notifications', exact: true });
      const enable = notifications.getByRole('button', { name: 'On', exact: true });
      await enable.click({ button: 'right' });
      assert.equal(await enable.getAttribute('aria-pressed'), 'false');
      await enable.tap();
      await client.waitForState((s) => s.settings.announcements.notificationsEnabled);
      const recover = page.getByRole('button', { name: 'Open settings', exact: true });
      await recover.click({ button: 'right' });
      assert.equal(recovery.length, 0);
      await recover.tap();
      await page.locator('button:enabled').filter({ hasText: 'Open settings' }).waitFor();
      assert.deepEqual(recovery, [{ permission: 'notifications', action: 'openSettings' }]);
      const speech = page.getByRole('group', { name: 'Spoken alerts', exact: true });
      const silent = speech.getByRole('button', { name: 'Off', exact: true });
      await silent.click({ button: 'right' });
      assert.equal(await silent.getAttribute('aria-pressed'), 'false');
      await silent.tap();
      await client.waitForState(
        (s) => !s.settings.announcements.speechEnabled && s.settings.announcements.notificationsEnabled
      );
      const volume = page.getByRole('slider', { name: 'Announcement volume', exact: true });
      assert.equal(await volume.count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Test combined' }).count(), 0);
      await notifications.getByRole('button', { name: 'Off', exact: true }).press('Enter');
      await client.waitForState((s) => !s.settings.announcements.notificationsEnabled);
      await page.getByText('Log only', { exact: true }).waitFor();
      assert.equal(await recover.count(), 0);
      await speech.getByRole('button', { name: 'On', exact: true }).press('Enter');
      await client.waitForState((s) => s.settings.announcements.speechEnabled);
      assert.equal(await volume.inputValue(), '0');
      const battery = page.getByRole('group', { name: 'Battery voltage', exact: true });
      const on = battery.getByRole('button', { name: 'On', exact: true });
      const off = battery.getByRole('button', { name: 'Off', exact: true });
      assert.equal(await on.getAttribute('aria-pressed'), 'true');
      const beforeBattery = requests.filter((x) => x === 'settings.update').length;
      await off.click({ button: 'right' });
      await off.dispatchEvent('pointerdown', { isPrimary: false, button: 0, pointerId: 2 });
      await off.dispatchEvent('pointerup', { isPrimary: false, button: 0, pointerId: 2 });
      await off.evaluate((el) =>
        el.addEventListener('pointerdown', (event) =>
          el.setAttribute('data-pointer-id', String((event as PointerEvent).pointerId))
        )
      );
      await off.hover();
      await page.mouse.down();
      await off.dispatchEvent('pointercancel', {
        isPrimary: true,
        pointerId: Number(await off.getAttribute('data-pointer-id')),
      });
      await page.mouse.up();
      assert.equal(await on.getAttribute('aria-pressed'), 'true');
      assert.equal(requests.filter((x) => x === 'settings.update').length, beforeBattery);
      await off.tap();
      await client.waitForState((s) => !s.settings.announcements.batteryChargeEnabled);
      assert.equal(requests.filter((x) => x === 'settings.update').length, beforeBattery + 1);
      await on.focus();
      await page.keyboard.press('Enter');
      await client.waitForState((s) => s.settings.announcements.batteryChargeEnabled);
      await off.dispatchEvent('click', { detail: 0 });
      await client.waitForState((s) => !s.settings.announcements.batteryChargeEnabled);
      await on.click();
      await client.waitForState((s) => s.settings.announcements.batteryChargeEnabled);
      assert.equal(requests.filter((x) => x === 'settings.update').length, beforeBattery + 4);
      const footpad = page
        .getByRole('group', { name: 'Footpad', exact: true })
        .getByRole('button', { name: 'On', exact: true });
      const footpadOff = page
        .getByRole('group', { name: 'Footpad', exact: true })
        .getByRole('button', { name: 'Off', exact: true });
      const delay = page.getByRole('slider', { name: 'Footpad delay', exact: true });
      assert.equal(await delay.count(), 0, 'disabled footpad options are hidden');
      await footpad.dispatchEvent('pointerdown', { isPrimary: false, button: 0, pointerId: 2 });
      await footpad.dispatchEvent('pointerup', { isPrimary: false, button: 0, pointerId: 2 });
      await footpad.click({ button: 'right' });
      assert.equal(await footpad.getAttribute('aria-pressed'), 'false');
      await footpad.tap();
      await client.waitForState((s) => s.settings.announcements.footpadEnabled);
      await delay.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await delay.blur();
      await client.waitForState((s) => s.settings.announcements.footpadDelaySeconds === 3);
      await footpadOff.focus();
      await page.keyboard.press('Enter');
      await client.waitForState((s) => !s.settings.announcements.footpadEnabled);
      await page.reload();
      assert.equal(await delay.count(), 0);
      await footpad.click();
      await delay.waitFor();
      assert.equal(await delay.inputValue(), '3');
      await client.waitForState((s) => s.settings.announcements.footpadEnabled);
      // Native slider mouse and touch changes stay within whole-second steps.
      await delay.scrollIntoViewIfNeeded();
      const bounds = (await delay.boundingBox())!;
      await page.mouse.click(bounds.x + bounds.width - 8, bounds.y + bounds.height / 2);
      await client.waitForState((s) => s.settings.announcements.footpadDelaySeconds === 5);
      await page.touchscreen.tap(bounds.x + 8, bounds.y + bounds.height / 2);
      await delay.blur();
      await client.waitForState((s) => s.settings.announcements.footpadDelaySeconds === 1);
      const temperature = page.getByRole('group', { name: 'Temperature', exact: true });
      const cellThreshold = page.getByRole('slider', { name: 'Battery cell threshold', exact: true });
      const componentThreshold = page.getByRole('slider', { name: 'Controller, motor and BMS circuitry threshold' });
      assert.equal(await cellThreshold.count(), 0);
      await temperature.getByRole('button', { name: 'On', exact: true }).tap();
      await client.waitForState((s) => s.settings.announcements.temperatureEnabled);
      assert.equal(await cellThreshold.getAttribute('aria-valuetext'), '45 °C');
      assert.equal(await componentThreshold.getAttribute('aria-valuetext'), '75 °C');
      await cellThreshold.press('Home');
      await client.waitForState((s) => s.settings.announcements.batteryTemperatureThresholdC === 30);
      await componentThreshold.press('End');
      await client.waitForState((s) => s.settings.announcements.componentTemperatureThresholdC === 100);
      await temperature.getByRole('button', { name: 'Off', exact: true }).press('Enter');
      await client.waitForState((s) => !s.settings.announcements.temperatureEnabled);
      await cellThreshold.waitFor({ state: 'detached' });
      const { settings: current } = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: current.revision,
        patch: { unitPreferences: { ...current.unitPreferences, temperature: 'imperial' }, accentPreference: 'rose' },
      });
      await temperature.getByRole('button', { name: 'On', exact: true }).click();
      await client.waitForState((s) => s.settings.announcements.temperatureEnabled);
      assert.equal(await cellThreshold.getAttribute('aria-valuetext'), '86 °F');
      assert.equal(await componentThreshold.getAttribute('aria-valuetext'), '212 °F');
      await page.waitForFunction(() => document.documentElement.dataset.accent === 'rose');
      const sliderAccents = await page.getByRole('slider').evaluateAll((sliders) => {
        const accent = document.createElement('span');
        accent.style.color = getComputedStyle(document.documentElement).getPropertyValue('--app-accent-fill');
        return { expected: accent.style.color, actual: sliders.map((slider) => getComputedStyle(slider).accentColor) };
      });
      assert.deepEqual(sliderAccents.actual, Array(4).fill(sliderAccents.expected));
      const control = page.getByRole('group', { name: 'Lower other audio while speaking', exact: true });
      assert.equal(await control.count(), 1);
      const button = page.getByRole('button', { name: 'Test combined', exact: true });
      // Cancellation and non-primary pointers must not activate speech.
      await button.evaluate((el) =>
        el.addEventListener('pointerdown', (event) =>
          el.setAttribute('data-pointer-id', String((event as PointerEvent).pointerId))
        )
      );
      await button.hover();
      await page.mouse.down();
      const pointerId = Number(await button.getAttribute('data-pointer-id'));
      await button.dispatchEvent('pointercancel', { pointerId, isPrimary: true });
      await page.mouse.up();
      await button.click({ button: 'right' });
      assert.equal(requests.filter((x) => x === 'announcements.test').length, 0);
      await button.tap();
      await page.getByText('Test finished silently: announcement volume is muted.', { exact: true }).waitFor();
      assert.equal(requests.filter((x) => x === 'announcements.test').length, 1);
      for (const name of ['Test combined', 'Test speed']) {
        await page.getByRole('button', { name, exact: true }).tap();
        await page.getByText('Test finished silently: announcement volume is muted.', { exact: true }).waitFor();
      }
      assert.equal(requests.filter((x) => x === 'announcements.test').length, 3);
      assert.equal(await page.getByRole('button', { name: 'Voice settings', exact: true }).count(), 0);
      let voiceRequests = 0;
      let failSaves = true;
      let automaticSaves = 0;
      let speechRequests = 0;
      let savedLoad = 65;
      let loadAtTest: number | undefined;
      const automatic = await browser.newPage({ hasTouch: true });
      if (name === 'chromium')
        await automatic.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await automatic.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const request = JSON.parse(String(raw));
          if (request.method === 'settings.update') {
            automaticSaves++;
            if (failSaves)
              socket.send(
                JSON.stringify({ id: request.id, error: { code: 'unavailable', message: 'Test save failure' } })
              );
            else setTimeout(() => server.send(raw), 250);
          } else if (request.method === 'announcements.test') {
            speechRequests++;
            loadAtTest = savedLoad;
            server.send(raw);
          } else if (request.method === 'announcements.openVoiceSettings') {
            voiceRequests++;
            setTimeout(
              () =>
                socket.send(
                  JSON.stringify(
                    voiceRequests === 1
                      ? { id: request.id, error: { code: 'unavailable', message: 'Test launch failure' } }
                      : { id: request.id, result: { accepted: true } }
                  )
                ),
              100
            );
          } else server.send(raw);
        });
        server.onMessage((raw) => {
          const message = JSON.parse(String(raw));
          if (message.result?.announcements) savedLoad = message.result.announcements.loadThresholdPercent;
          const state = message.event === 'state.changed' ? message.data : message.result;
          if (state?.announcementAudio) {
            state.announcementAudio.loweringControl = 'automatic';
            state.announcementAudio.voiceSettingsAvailable = true;
          }
          socket.send(JSON.stringify(message));
        });
      });
      await automatic.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await automatic.goto(`${endpoint.origin}/#/settings/announcements`);
      await automatic.getByRole('slider', { name: 'Announcement volume', exact: true }).waitFor();
      assert.equal(
        await automatic.getByRole('group', { name: 'Lower other audio while speaking', exact: true }).count(),
        0
      );
      const failedDelay = automatic.getByRole('slider', { name: 'Footpad delay', exact: true });
      await failedDelay.focus();
      await automatic.keyboard.press('End');
      await failedDelay.blur();
      await automatic
        .getByText('Couldn’t save ride alerts. Your edits are still here. Try again.', { exact: true })
        .waitFor();
      assert.equal(await failedDelay.inputValue(), '5');
      assert.equal((await client.request('state.get', {})).settings.announcements.footpadDelaySeconds, 1);
      await automatic.getByLabel('Load threshold (%)', { exact: true }).fill('77');
      await automatic.getByLabel('Load threshold (%)', { exact: true }).blur();
      await automatic
        .getByText('Couldn’t save ride alerts. Your edits are still here. Try again.', { exact: true })
        .waitFor();
      assert.equal(await automatic.getByLabel('Load threshold (%)', { exact: true }).inputValue(), '77');
      const voiceSection = automatic.getByRole('region', { name: 'Announcement voice', exact: true });
      await voiceSection.getByRole('heading', { name: 'Announcement voice', exact: true }).waitFor();
      const voiceButton = voiceSection.getByRole('button', { name: 'Voice settings', exact: true });
      await voiceButton.click({ button: 'right' });
      assert.equal(voiceRequests, 0);
      await voiceButton.tap();
      await automatic
        .getByText('Could not open voice settings. Open text-to-speech settings on your device and try again.', {
          exact: true,
        })
        .waitFor();
      assert.equal(voiceRequests, 1);
      assert.equal(await automatic.getByLabel('Load threshold (%)', { exact: true }).inputValue(), '77');
      await voiceButton.focus();
      await automatic.waitForFunction(() => {
        const button = [...document.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === 'Voice settings'
        );
        return button && !button.disabled;
      });
      await voiceButton.press('Enter');
      await automatic
        .getByText(
          'Settings opened. Choose and fully download an offline English voice, then return here to test it.',
          { exact: true }
        )
        .waitFor();
      assert.equal(voiceRequests, 2);
      assert.equal(await automatic.getByLabel('Load threshold (%)', { exact: true }).inputValue(), '77');
      // Failed automatic saves retain edits and never allow a test with old settings.
      await automatic.getByRole('button', { name: 'Test combined', exact: true }).tap();
      await automatic
        .getByText('Couldn’t save ride alerts. Your edits are still here. Try again.', { exact: true })
        .waitFor();
      assert.equal(speechRequests, 0);
      failSaves = false;
      await automatic.getByRole('button', { name: 'Retry saving', exact: true }).tap();
      // A delayed save of 77 must not replace a newer, still-focused edit.
      const loadInput = automatic.getByLabel('Load threshold (%)', { exact: true });
      await loadInput.fill('81');
      await client.waitForState((s) => s.settings.announcements.loadThresholdPercent === 77);
      assert.equal(await loadInput.inputValue(), '81');
      assert.equal((await client.request('state.get', {})).settings.announcements.loadThresholdPercent, 77);
      await automatic.getByRole('button', { name: 'Test combined', exact: true }).tap();
      await automatic.getByText('Test finished silently: announcement volume is muted.', { exact: true }).waitFor();
      assert.equal(speechRequests, 1);
      assert.equal(loadAtTest, 81);
      assert.equal((await client.request('state.get', {})).settings.announcements.loadThresholdPercent, 81);
      const beforeInvalid = automaticSaves;
      const interval = automatic.getByLabel('Repeat every (seconds)', { exact: true });
      await interval.fill('0');
      await interval.blur();
      assert.equal(automaticSaves, beforeInvalid);
      await interval.fill('2');
      await interval.blur();
      await client.waitForState((s) => s.settings.announcements.repeatIntervalSeconds === 2);
      assert.equal(automaticSaves, beforeInvalid + 1);
      // The adjustable lowering control saves immediately too.
      await control.getByRole('button', { name: 'Off', exact: true }).tap();
      await client.waitForState((s) => !s.settings.announcements.lowerOtherAudio);
      // Inline errors persist after blur and focus changes, with no native popovers.
      const speedInput = page.getByLabel('Speed threshold (km/h)', { exact: true });
      await speedInput.evaluate((input) => {
        const form = input.closest('form')!;
        form.dataset.invalidEvents = '0';
        form.addEventListener(
          'invalid',
          () => {
            form.dataset.invalidEvents = String(Number(form.dataset.invalidEvents) + 1);
          },
          true
        );
      });
      const savedBeforeErrors = (await client.request('state.get', {})).settings.announcements;
      const requestsBeforeErrors = requests.filter((x) => x === 'settings.update').length;
      await speedInput.fill('0');
      await speedInput.blur();
      const speedHint = page.locator('#announcement-speed-error');
      await speedHint.waitFor();
      assert.match(await speedHint.innerText(), /0\.001 to 200 km\/h/);
      assert.equal(await speedInput.getAttribute('aria-invalid'), 'true');
      assert.equal(await speedInput.getAttribute('aria-describedby'), 'announcement-speed-error');
      assert.match((await speedHint.getAttribute('class')) ?? '', /text-danger/);
      await page.getByLabel('Load threshold (%)', { exact: true }).focus();
      assert.equal(await speedHint.isVisible(), true);
      await button.tap();
      assert.equal(requests.filter((x) => x === 'announcements.test').length, 3);
      assert.equal(requests.filter((x) => x === 'settings.update').length, requestsBeforeErrors);
      await speedInput.fill('201');
      assert.equal(await speedHint.isVisible(), true);
      await speedInput.fill('');
      await speedInput.blur();
      assert.equal(await speedHint.isVisible(), true);
      await speedInput.fill('0');
      const beforeUnitChange = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: beforeUnitChange.settings.revision,
        patch: { unitPreferences: { ...beforeUnitChange.settings.unitPreferences, speed: 'imperial' } },
      });
      await client.waitForState((s) => s.settings.unitPreferences.speed === 'imperial');
      await page.getByLabel('Speed threshold (mph)', { exact: true }).waitFor();
      await page.getByText('Enter a speed from 0.001 to 124.274 mph.', { exact: true }).waitFor();
      assert.match(await speedHint.innerText(), /124\.274 mph/);
      const load = page.getByLabel('Load threshold (%)', { exact: true });
      const repeat = page.getByLabel('Repeat every (seconds)', { exact: true });
      await load.fill('101');
      await load.blur();
      await page.locator('#announcement-load-error').waitFor();
      await repeat.fill('1.5');
      await repeat.blur();
      await page.locator('#announcement-interval-error').waitFor();
      assert.deepEqual((await client.request('state.get', {})).settings.announcements, savedBeforeErrors);
      await speedHint.locator('..').screenshot({ path: join(tmpdir(), `float-view-announcement-inline-${name}.png`) });
      const mphInput = page.getByLabel('Speed threshold (mph)', { exact: true });
      await mphInput.fill('20');
      assert.equal(await speedHint.count(), 0);
      assert.equal(await mphInput.getAttribute('aria-invalid'), null);
      await mphInput.blur();
      await load.fill('75');
      await load.blur();
      assert.equal(await page.locator('#announcement-load-error').count(), 0);
      assert.equal(await page.locator('#announcement-interval-error').isVisible(), true);
      await repeat.fill('2');
      await repeat.blur();
      await client.waitForState(
        (s) =>
          s.settings.announcements.loadThresholdPercent === 75 &&
          Math.abs(s.settings.announcements.speedThresholdKph - 20 / 0.621371192237334) < 0.001
      );
      assert.equal(await page.locator('#announcement-interval-error').count(), 0);
      assert.equal(await mphInput.evaluate((input) => input.closest('form')!.dataset.invalidEvents), '0');
      // Invalid values stay reachable if their alert is disabled before correction.
      await mphInput.fill('0');
      await mphInput.blur();
      await page
        .getByRole('group', { name: 'Speed', exact: true })
        .getByRole('button', { name: 'Off', exact: true })
        .tap();
      assert.equal(await mphInput.isVisible(), true);
      await mphInput.fill('20');
      await mphInput.blur();
      await client.waitForState((s) => !s.settings.announcements.speedEnabled);
      await mphInput.waitFor({ state: 'hidden' });
      assert.equal(await page.getByText('Announcement settings saved.', { exact: true }).count(), 0);
      await automatic.close();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });

  test(`${name}: Live announcement history follows new alerts and survives a reload`, { timeout: 45_000 }, async () => {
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
        trackingMode: 'guest',
      });
      await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const page = await browser.newPage({
        hasTouch: true,
        reducedMotion: 'reduce',
        viewport: { width: 390, height: 844 },
      });
      page.setDefaultTimeout(7000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      const entries: { id: number; firedAt: string; kind: string; parts: string[] }[] = [];
      let reads = 0;
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const request = JSON.parse(String(raw));
          if (request.method === 'announcements.history') {
            reads++;
            socket.send(JSON.stringify({ id: request.id, result: entries }));
          } else server.send(raw);
        });
        server.onMessage((raw) => {
          const msg = JSON.parse(String(raw));
          const state = msg.event === 'state.changed' ? msg.data : msg.result;
          if (state?.activeConnection) state.latestAnnouncementId = entries[0]?.id ?? null;
          socket.send(JSON.stringify(msg));
        });
      });
      await page.goto(`${endpoint.origin}/#/live`);
      const menu = page.getByRole('button', { name: 'Board actions', exact: true });
      const action = page.getByRole('button', { name: 'Alert log…', exact: true });
      const dialog = page.getByRole('dialog', { name: 'Alert log' });
      await menu.tap();
      await action.getByText('No alerts this ride').waitFor();
      assert.equal(reads, 0);
      await action.click({ button: 'right' });
      assert.equal(await dialog.count(), 0);
      await action.tap();
      await dialog.getByText('No alerts yet').waitFor();
      entries.unshift({ id: 1, firedAt: '2026-01-01T12:00:00Z', kind: 'load', parts: ['Duty cycle 78%', '32 km/h'] });
      await dialog.getByText('Duty cycle 78%').waitFor();
      entries.unshift({ id: 2, firedAt: '2026-01-01T12:01:00Z', kind: 'temperature', parts: ['Motor 83°C'] });
      await dialog.getByRole('listitem').first().getByText('Motor 83°C').waitFor();
      await dialog.getByText('2 alerts this ride · Includes muted alerts', { exact: true }).waitFor();
      assert.equal(await dialog.locator('time').count(), 2);
      assert.equal(reads, 2);
      entries.unshift({ ...entries[0]!, id: 3, firedAt: '2026-01-01T12:02:00Z' });
      const group = dialog.getByRole('button', { name: /High temperature/ });
      await group.getByText('×2').waitFor();
      assert.equal(await dialog.getByRole('listitem').count(), 2);
      await group.click({ button: 'right' });
      assert.equal(await group.getAttribute('aria-expanded'), 'false');
      await group.tap();
      const earlier = dialog.locator('time[datetime="2026-01-01T12:01:00Z"]');
      await earlier.waitFor();
      entries.unshift({ ...entries[0]!, id: 4, firedAt: '2026-01-01T12:03:00Z' });
      await group.getByText('×3').waitFor();
      assert.equal(await group.getAttribute('aria-expanded'), 'true');
      assert.equal(await dialog.locator('time').count(), 4);
      await group.press('Enter');
      await earlier.waitFor({ state: 'hidden' });
      await page.reload();
      await dialog.getByText('Motor 83°C').waitFor();
      await dialog.getByRole('button', { name: 'Done' }).press('Enter');
      await dialog.waitFor({ state: 'hidden' });
      await menu.tap();
      await action.getByText(/Motor 83°C/).waitFor();
      await action.getByText('4', { exact: true }).waitFor();
      await action.focus();
      entries.unshift({
        id: 5,
        firedAt: new Date(Date.now() - 125000).toISOString(),
        kind: 'battery',
        parts: ['Low battery voltage'],
      });
      await action.getByText(/Low battery voltage · 2 min ago/).waitFor();
      await action.getByText('5', { exact: true }).waitFor();
      assert.ok(await action.evaluate((el) => el === document.activeElement));
      const beforeOpening = reads;
      await action.press('Enter');
      await dialog.getByText('Low battery voltage').waitFor();
      assert.equal(reads, beforeOpening, 'the menu and log share one read');
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

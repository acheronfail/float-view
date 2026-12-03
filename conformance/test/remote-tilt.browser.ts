import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit, type Browser } from 'playwright';
import {
  getMockBootstrap,
  simulateMockRemoteTiltBlock,
  startMockServer,
  stopMockServer,
} from '../../frontend/backend-mock/index.ts';
import type { RemoteTiltInput } from '../../frontend/src/lib/backend/contract.ts';
import { ConformanceClient } from '../src/client.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
const generated = new URL('../generated/remote-tilt-review/', import.meta.url);

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: Remote tilt controls and in-app Refloat setup`, { timeout: 45_000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true, remoteTiltPreview: true });
    const endpoint = getMockBootstrap(port);
    let client: ConformanceClient | undefined;
    let browser: Browser | undefined;
    try {
      client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
      browser = await engine.launch();
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scanned = await client.waitForState((state) => state.discoveredDevices.length > 0);
      await client.request('device.connect', {
        deviceId: scanned.discoveredDevices[0]!.deviceId,
        trackingMode: 'guest',
      });
      await client.waitForState((state) => state.activeConnection?.refloatControls?.remoteTilt === 'ready');
      const page = await browser.newPage({
        hasTouch: true,
        reducedMotion: 'reduce',
        colorScheme: 'dark',
        viewport: { width: 390, height: 844 },
      });
      page.setDefaultTimeout(7_000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      const errors: string[] = [];
      const requests: RemoteTiltInput[] = [];
      let rejectNextHold = false;
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const request = JSON.parse(String(raw));
          if (request.method === 'refloat.remoteTilt.input') {
            requests.push(request.params);
            if (rejectNextHold && request.params.phase === 'begin') {
              rejectNextHold = false;
              socket.send(
                JSON.stringify({
                  id: request.id,
                  error: { code: 'invalid_state', message: 'Remote tilt is unavailable' },
                })
              );
              return;
            }
          }
          server.send(raw);
        });
      });
      const screenshot = async (state: string) => {
        if (name === 'chromium') {
          await mkdir(generated, { recursive: true });
          await page.screenshot({ path: new URL(`${state}.png`, generated).pathname });
        }
      };

      await page.goto(`${endpoint.origin}/#/live`);
      const menu = page.getByRole('button', { name: 'Board actions', exact: true });
      await menu.tap();
      const actions = page.getByRole('dialog', { name: 'Board actions', exact: true });
      const tiltAction = actions.getByRole('button', { name: 'Remote tilt…', exact: true });
      await tiltAction.waitFor();
      const disable = actions.getByRole('button', { name: 'Disable Refloat…', exact: true });
      await disable.getByText('Disable Refloat', { exact: true }).waitFor();
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await disable.evaluate((button) => button.scrollWidth <= button.clientWidth));
        const disableBounds = await disable.boundingBox();
        const tiltBounds = await tiltAction.boundingBox();
        assert.ok(disableBounds && tiltBounds);
        assert.equal(disableBounds.y, tiltBounds.y);
        assert.ok(disableBounds.x < tiltBounds.x, 'Disable Refloat stays to the left of Remote tilt');
      }
      const refloatMenuEntries = actions
        .getByRole('region', { name: 'Quick controls', exact: true })
        .getByRole('button', {
          name: /^(Refloat config|Tunes…|Remote tilt…)$/,
        });
      assert.deepEqual(
        (await refloatMenuEntries.allTextContents()).map((label) => label.trim()),
        ['Remote tilt', 'Tunes', 'Refloat config']
      );
      const tiltIcon = tiltAction.locator('.i-float-view-remote-tilt');
      assert.match(await tiltIcon.evaluate((icon) => getComputedStyle(icon).maskImage), /^url\(/);
      await screenshot('01-menu');
      await tiltAction.tap();
      const dialog = page.getByRole('dialog', { name: 'Remote tilt', exact: true });
      const slider = dialog.getByRole('slider', { name: 'Remote tilt', exact: true });
      const status = dialog.getByRole('status');
      const checkStatusAboveRail = async () => {
        const statusBox = (await status.boundingBox())!;
        const railBox = (await slider.boundingBox())!;
        assert.ok(statusBox.y + statusBox.height <= railBox.y);
      };
      const reverse = dialog.getByRole('switch', { name: 'Reverse slider direction' });
      await dialog.getByText('Hold and drag. Release to center.').waitFor();
      await checkStatusAboveRail();
      assert.equal(await reverse.getAttribute('aria-checked'), 'false');
      assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');
      assert.equal(requests.length, 0);
      await screenshot('02-centered');

      const rail = (await slider.boundingBox())!;
      const x = rail.x + rail.width / 2;
      const y = rail.y + rail.height / 2;
      await slider.click({ button: 'right' });
      assert.equal(requests.length, 0);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - rail.height / 4);
      await dialog.getByText('-2.0°', { exact: true }).waitFor();
      assert.equal(await slider.getAttribute('aria-valuetext'), '50% nose down');
      await screenshot('03-nose-down');
      const gesture = requests[0]!.gestureId;
      assert.deepEqual(requests[0], { gestureId: gesture, phase: 'begin', input: 0 });
      assert.equal(
        requests.some((request) => request.phase === 'update' && request.input === 50),
        true
      );
      await page.mouse.up();
      await dialog.getByText('0.0°', { exact: true }).waitFor();
      assert.deepEqual(requests.at(-1), { gestureId: gesture, phase: 'end' });
      assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');

      await slider.focus();
      await page.keyboard.down('ArrowDown');
      await dialog.getByText('+0.4°', { exact: true }).waitFor();
      await page.keyboard.up('ArrowDown');
      await dialog.getByText('0.0°', { exact: true }).waitFor();

      const beforeReverse = requests.length;
      await reverse.click({ button: 'right' });
      assert.equal(await reverse.getAttribute('aria-checked'), 'false');
      await reverse.tap();
      await dialog.getByRole('switch', { name: 'Reverse slider direction', checked: true }).waitFor();
      assert.equal((await client.request('state.get', {})).settings.remoteTiltDirectionReversed, true);
      assert.equal(requests.length, beforeReverse);

      await slider.evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error('Remote tilt slider must be an input');
        input.addEventListener('pointerdown', (event) => (input.dataset.pointer = String(event.pointerId)), {
          once: true,
        });
      });
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - rail.height / 4);
      await dialog.getByText('+2.0°', { exact: true }).waitFor();
      assert.equal(await slider.getAttribute('aria-valuetext'), '50% nose up');
      assert.equal(
        requests.some((request) => request.phase === 'update' && request.input === -50),
        true
      );
      await screenshot('04-reversed-nose-up');
      await slider.dispatchEvent('pointercancel', {
        pointerId: Number(await slider.getAttribute('data-pointer')),
        isPrimary: true,
      });
      await page.mouse.up();
      await dialog.getByText('0.0°', { exact: true }).waitFor();
      assert.equal(requests.at(-1)?.phase, 'end');

      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - rail.height / 4);
      await dialog.getByText('+2.0°', { exact: true }).waitFor();
      const heldGesture = requests.at(-1)!.gestureId;
      simulateMockRemoteTiltBlock('waitingForTelemetry');
      await dialog.getByText('Waiting for board telemetry…').waitFor();
      assert.equal(await slider.isDisabled(), false);
      await checkStatusAboveRail();
      await screenshot('05-telemetry-pause');
      await page.mouse.move(x, y - (rail.height * 3) / 8);
      simulateMockRemoteTiltBlock(null);
      await dialog.getByText('+3.0°', { exact: true }).waitFor();
      assert.deepEqual(requests.at(-1), { gestureId: heldGesture, phase: 'update', input: -75 });
      simulateMockRemoteTiltBlock('notBalancing');
      await dialog.getByText('Available while the board is balancing.').waitFor();
      await dialog.getByText('0.0°', { exact: true }).waitFor();
      assert.equal(await slider.isDisabled(), true);
      assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');
      assert.equal(requests.at(-1)?.phase, 'end');
      await screenshot('06-not-balancing');
      const afterDisengagement = requests.length;
      simulateMockRemoteTiltBlock(null);
      await dialog.getByText('Hold and drag. Release to center.').waitFor();
      await page.mouse.move(x, y + rail.height / 4);
      await page.mouse.up();
      assert.equal(requests.length, afterDisengagement, 'the old press cannot resume when balancing resumes');

      await page.setViewportSize({ width: 320, height: 568 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(
        await slider.evaluate((node) => [
          getComputedStyle(node).touchAction,
          getComputedStyle(node.parentElement!).touchAction,
        ]),
        ['none', 'none']
      );
      if (name === 'chromium') {
        await page.setViewportSize({ width: 320, height: 340 });
        const scroller = dialog.locator('.overflow-y-auto').first();
        assert.equal(await scroller.evaluate((node) => node.scrollHeight > node.clientHeight), true);
        assert.equal(await scroller.evaluate((node) => getComputedStyle(node).touchAction), 'auto');
        await slider.scrollIntoViewIfNeeded();
        const scrollTop = await scroller.evaluate((node) => node.scrollTop);
        const track = (await slider.boundingBox())!;
        const touch = await page.context().newCDPSession(page);
        try {
          for (const touchX of [track.x + 3, track.x + track.width - 3]) {
            const touchY = track.y + track.height * 0.65;
            await touch.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [{ x: touchX, y: touchY }],
            });
            await touch.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: touchX, y: touchY - track.height / 4 }],
            });
            await dialog.getByText('+2.0°', { exact: true }).waitFor();
            assert.equal(await scroller.evaluate((node) => node.scrollTop), scrollTop);
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await dialog.getByText('0.0°', { exact: true }).waitFor();
            assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');
          }
        } finally {
          await touch.detach();
        }
        await page.setViewportSize({ width: 320, height: 568 });
      }
      const beforeReload = requests.length;
      await dialog.getByRole('button', { name: 'Done', exact: true }).tap();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Board actions');
      await page.reload();
      await menu.tap();
      await actions.getByRole('button', { name: 'Remote tilt…', exact: true }).tap();
      assert.equal(await reverse.getAttribute('aria-checked'), 'true');
      assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');
      await reverse.press('Space');
      await dialog.getByRole('switch', { name: 'Reverse slider direction', checked: false }).waitFor();
      assert.equal((await client.request('state.get', {})).settings.remoteTiltDirectionReversed, false);
      assert.equal(requests.length, beforeReload);
      await page.setViewportSize({ width: 390, height: 844 });
      simulateMockRemoteTiltBlock('configurationRequired');
      await dialog.getByText('Apply Refloat configuration to enable Remote Tilt.').waitFor();
      assert.equal(await slider.isDisabled(), true);
      await checkStatusAboveRail();
      const setup = dialog.getByRole('button', { name: 'Set up Remote Tilt' });
      const disabledRail = (await slider.boundingBox())!;
      const setupButton = (await setup.boundingBox())!;
      assert.ok(
        setupButton.y >= disabledRail.y && setupButton.y + setupButton.height <= disabledRail.y + disabledRail.height
      );
      await screenshot('07-setup-required');
      await setup.tap();
      const editor = page.getByRole('dialog', { name: 'Configure Refloat' });
      await dialog.waitFor({ state: 'hidden' });
      const stagedNotice = editor.getByRole('status').filter({ hasText: 'Remote Tilt changes staged.' });
      await stagedNotice.waitFor();
      const remoteSection = editor.getByRole('heading', { name: 'Remote · Remote Tiltback', exact: true });
      await remoteSection.waitFor();
      const write = editor.getByRole('button', { name: 'Write configuration', exact: true });
      await write.and(page.locator('button:enabled')).waitFor();
      assert.match((await write.getAttribute('aria-describedby')) ?? '', /\brefloat-tilt-setup-status\b/);
      await screenshot('08-settings-staged');
      await page.setViewportSize({ width: 390, height: 480 });
      const noticeBox = (await stagedNotice.boundingBox())!;
      const writeBox = (await write.boundingBox())!;
      assert.ok(noticeBox.y + noticeBox.height <= writeBox.y);
      assert.ok(writeBox.y + writeBox.height <= 480);
      assert.ok(
        await remoteSection.evaluate((heading) => {
          const scroller = heading.closest('.overflow-y-auto');
          if (!scroller) return false;
          scroller.scrollTop = scroller.scrollHeight;
          return scroller.scrollTop > 0;
        })
      );
      assert.deepEqual(await stagedNotice.boundingBox(), noticeBox);
      assert.deepEqual(await write.boundingBox(), writeBox);
      await page.setViewportSize({ width: 390, height: 844 });
      await write.tap();
      const review = page.getByRole('alertdialog', { name: 'Write persistent Refloat configuration?' });
      for (const label of ['Remote Type:', 'Tiltback Angle Limit:', 'Maximum Move Speed:'])
        await review.getByText(label, { exact: true }).waitFor();
      await screenshot('09-review-changes');
      await review.getByRole('button', { name: 'Write and verify', exact: true }).tap();
      await review.waitFor({ state: 'hidden' });
      await editor.getByText('Refloat configuration written and verified.').waitFor();
      const written = await client.request('refloat.configuration.read', { source: 'current', refresh: false });
      assert.deepEqual(written.values.inputtilt_remote_type, { type: 'integer', value: 1 });
      assert.deepEqual(written.values.inputtilt_angle_limit, { type: 'double', value: 5 });
      assert.deepEqual(written.values['remote.max_move_speed'], { type: 'integer', value: 0 });
      await screenshot('10-write-complete');
      await editor.getByRole('button', { name: 'Done', exact: true }).tap();
      await dialog.getByText('Available while the board is balancing.').waitFor();
      assert.equal(await slider.isDisabled(), true);
      await screenshot('11-return-after-setup');
      simulateMockRemoteTiltBlock(null);
      await dialog.getByText('Hold and drag. Release to center.').waitFor();
      for (const [block, message, file] of [
        [
          'motorOutputUnavailable',
          'Remote Tilt requires VESC remote motor output to be off.',
          '12-motor-output-blocked',
        ],
        ['unavailable', 'Remote tilt is temporarily unavailable.', '13-temporarily-unavailable'],
      ] as const) {
        simulateMockRemoteTiltBlock(block);
        await dialog.getByText(message).waitFor();
        assert.equal(await slider.isDisabled(), true);
        await screenshot(file);
      }
      simulateMockRemoteTiltBlock(null);
      await status.getByText('Hold and drag. Release to center.').waitFor();
      rejectNextHold = true;
      await slider.focus();
      await page.keyboard.down('ArrowUp');
      await status.getByText('Tilt input was interrupted. Press again to retry.').waitFor();
      await page.keyboard.up('ArrowUp');
      assert.equal(await slider.getAttribute('aria-valuetext'), 'Centered');
      await screenshot('14-interrupted');
      assert.deepEqual(errors, []);
    } finally {
      client?.close();
      await browser?.close();
      await stopMockServer();
    }
  });
}

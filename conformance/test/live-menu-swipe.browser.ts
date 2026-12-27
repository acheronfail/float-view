import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';
import { swipeBack } from './support/edge-back.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: dashboard swipes preview and open Board actions`, { timeout: 60000 }, async () => {
    const browser = await engine.launch();
    const port = await startMockServer(0, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    try {
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scanned = await client.waitForState((s) => s.discoveredDevices.length > 0);
      const deviceId = scanned.discoveredDevices[0]!.deviceId;
      await client.request('device.connect', { deviceId, trackingMode: 'saved' });
      const state = await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const savedDeviceId = state.activeConnection!.savedDeviceId!;
      const page = await browser.newPage({
        viewport: { width: 390, height: 650 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(7000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.route(`${endpoint.origin}/api/bootstrap`, (route) =>
        route.fulfill({ json: { webSocketUrl: endpoint.webSocketUrl, platform: 'web' } })
      );
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        Object.assign(window, {
          floatViewFeedback: {
            postMessage() {
              document.body.dataset.ticks = String(Number(document.body.dataset.ticks ?? 0) + 1);
            },
          },
        });
      });
      const profile = await client.request('boardProfile.get', { savedDeviceId });
      await client.request('boardProfile.update', {
        savedDeviceId,
        expectedRevision: profile.revision,
        patch: {
          customDashboard: {
            version: 1,
            widgets: Array.from({ length: 8 }, (_, i) => ({
              id: 'speed' + i,
              kind: 'reading',
              field: 'speedKph',
              presentation: 'number',
              size: 'large',
            })),
          },
        },
      });
      await page.goto(`${endpoint.origin}/#/live`);
      await page.locator('.live-value-button').first().waitFor();
      const menu = page.getByRole('button', { name: 'Detailed View', exact: true });
      const preview = page.locator('.menu-swipe.visible');
      // Chromium drives the native scroll pipeline. WebKit exposes taps only, so replay
      // pointer streams there against the actual viewport gutters and route content.
      const cdp = name === 'chromium' ? await page.context().newCDPSession(page) : null;
      async function touch(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x: number, y = 350) {
        if (cdp) {
          await cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }],
          });
        } else {
          await page.evaluate(
            ({ type, x, y }) => {
              const target =
                x < 10 || x > 380
                  ? document.elementFromPoint(x, y)!
                  : document.querySelector('section[aria-labelledby="app-title"]')!;
              target.dispatchEvent(
                new PointerEvent(
                  {
                    touchStart: 'pointerdown',
                    touchMove: 'pointermove',
                    touchEnd: 'pointerup',
                    touchCancel: 'pointercancel',
                  }[type],
                  {
                    pointerType: 'touch',
                    pointerId: 7,
                    isPrimary: true,
                    bubbles: true,
                    cancelable: true,
                    clientX: x,
                    clientY: y,
                  }
                )
              );
            },
            { type, x, y }
          );
        }
      }
      await touch('touchStart', 1);
      await touch('touchMove', 45);
      await preview.waitFor();
      assert.match(await preview.innerText(), /Menu/);
      const menuHint = (await preview.boundingBox())!;
      assert.ok(menuHint.x < 0);
      assert.ok(menuHint.y + menuHint.height <= 350 - 48, 'Menu clears the thumb');
      await touch('touchMove', 61);
      await page.locator('.menu-swipe.ready').waitFor();
      assert.equal(await preview.evaluate((el) => getComputedStyle(el).animationName), 'none');
      await touch('touchMove', 120);
      assert.equal(await page.locator('body').getAttribute('data-ticks'), '1');
      await touch('touchMove', 38);
      await touch('touchEnd', 38);
      assert.equal(await menu.count(), 0);
      await touch('touchStart', 180);
      await touch('touchMove', 290);
      await preview.waitFor();
      await touch('touchCancel', 290);
      await preview.waitFor({ state: 'hidden' });
      assert.equal(await menu.count(), 0);
      if (cdp) {
        const widget = (await page.locator('.live-value-button').first().boundingBox())!;
        const x = widget.x + widget.width / 2;
        const y = widget.y + widget.height / 2;
        await touch('touchStart', x, y);
        await touch('touchMove', x + 100, y);
        await preview.waitFor();
        await touch('touchEnd', x + 100, y);
        await menu.waitFor();
        await page.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });
      }
      await touch('touchStart', 180);
      await touch('touchMove', 280);
      await preview.waitFor();
      await page.evaluate(() =>
        window.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99, pointerType: 'touch', isPrimary: false }))
      );
      await touch('touchEnd', 280);
      await preview.waitFor({ state: 'hidden' });
      assert.equal(await menu.count(), 0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // A curved thumb path starts slightly more vertical, then turns inward.
      await touch('touchStart', 389);
      await touch('touchMove', 380, 339);
      assert.equal(await preview.count(), 0);
      await touch('touchMove', 360, 325);
      await preview.waitFor();
      await touch('touchMove', 329, 308);
      await page.locator('.menu-swipe.ready').waitFor();
      assert.ok((await preview.boundingBox())!.x > 250);
      assert.notEqual(await preview.evaluate((el) => getComputedStyle(el).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await touch('touchEnd', 329, 308);
      await menu.waitFor();
      const back = page.locator('.back-swipe.visible');
      const actions = page.getByRole('dialog', { name: 'Board actions' });
      const stationary = await actions.boundingBox();
      await touch('touchStart', 120);
      await touch('touchMove', 225);
      await touch('touchEnd', 225);
      assert.equal(await back.count(), 0);
      assert.equal(await menu.isVisible(), true);
      await touch('touchStart', 1);
      await touch('touchMove', 105);
      await back.waitFor();
      assert.equal(await preview.count(), 0);
      assert.equal(await back.innerText(), 'Back');
      assert.ok(await back.evaluate((el) => el.matches(':popover-open')));
      const above = (await back.boundingBox())!;
      assert.ok(above.y + above.height <= 350 - 48, 'Back clears the thumb on the left');
      assert.deepEqual(await actions.boundingBox(), stationary);
      await touch('touchCancel', 105);
      await back.waitFor({ state: 'hidden' });
      assert.equal(await menu.isVisible(), true);
      const notch = await page.addStyleTag({ content: '.back-swipe { --safe-top: 54px !important; }' });
      await touch('touchStart', 389, 130);
      await touch('touchMove', 289, 130);
      await back.waitFor();
      const below = (await back.boundingBox())!;
      assert.ok(below.y >= 130 + 48 && below.y + below.height < 650, 'Back flips below near the safe area');
      await touch('touchMove', 260, 165);
      assert.equal((await back.boundingBox())!.y, below.y, 'vertical drift keeps the hint on the same side');
      await touch('touchCancel', 260, 165);
      await back.waitFor({ state: 'hidden' });
      await notch.evaluate((el) => el.parentNode?.removeChild(el));
      const ticks = Number(await page.locator('body').getAttribute('data-ticks'));
      await touch('touchStart', 389);
      await touch('touchMove', 379, 361);
      assert.equal(await back.count(), 0);
      await touch('touchMove', 361, 374);
      await back.waitFor();
      const right = (await back.boundingBox())!;
      assert.ok(right.x > 300);
      assert.equal(right.y, above.y, 'both edges use the same height');
      await touch('touchMove', 329, 396);
      await page.locator('.back-swipe.ready').waitFor();
      assert.equal(await back.evaluate((el) => getComputedStyle(el).animationName), 'none');
      assert.equal(Number(await page.locator('body').getAttribute('data-ticks')), ticks + 1);
      await touch('touchEnd', 329, 396);
      await menu.waitFor({ state: 'hidden' });
      assert.match(page.url(), /#\/live$/);

      await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
      await touch('touchStart', 1);
      await touch('touchMove', 110);
      await back.waitFor();
      await page.evaluate(() => window.dispatchEvent(new Event('floatview:back', { cancelable: true })));
      await back.waitFor({ state: 'hidden' });
      await touch('touchEnd', 110);
      assert.equal(await menu.isVisible(), false);
      assert.match(page.url(), /#\/live$/, 'system Back takes over without a second dismissal');

      await touch('touchStart', 1);
      await touch('touchMove', 110);
      await touch('touchEnd', 110);
      await page.getByRole('button', { name: 'Live charts…' }).tap();
      await page.getByRole('dialog', { name: 'Live charts' }).waitFor();
      await touch('touchStart', 1);
      await touch('touchMove', 110);
      await back.waitFor();
      await touch('touchEnd', 110);
      await page.getByRole('dialog', { name: 'Live charts' }).waitFor({ state: 'hidden' });
      const trigger = page.getByRole('button', { name: 'Board actions', exact: true });
      assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);

      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await trigger.tap();
      await page.getByRole('button', { name: 'Refloat config', exact: true }).tap();
      await page.getByRole('dialog', { name: 'Configure Refloat' }).waitFor();
      assert.equal(await swipeBack(page, 'right'), true);
      await menu.waitFor();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await menu.click();
      await page.locator('.detailed-telemetry').waitFor();
      if (cdp) {
        // On the same scrollable content, an angled swipe keeps its pointer
        // stream through vertical drift, while a vertical pan scrolls normally.
        await touch('touchStart', 180, 450);
        await touch('touchMove', 202, 432);
        await touch('touchMove', 245, 365);
        await page.locator('.menu-swipe.ready').waitFor();
        await touch('touchCancel', 245, 365);
        assert.equal(await page.locator('.detailed-telemetry').evaluate((el) => el.parentElement!.scrollTop), 0);
        await touch('touchStart', 180, 450);
        await touch('touchMove', 178, 380);
        await touch('touchMove', 275, 310);
        await touch('touchEnd', 275, 310);
        await page.waitForFunction(() => document.querySelector('.detailed-telemetry')!.parentElement!.scrollTop > 0);
        assert.equal(await menu.count(), 0);
      }
      await touch('touchStart', 100);
      await touch('touchMove', 215);
      await touch('touchEnd', 215);
      await page.getByRole('button', { name: 'Custom View', exact: true }).click();
      const card = page.locator('[data-dashboard-widget]').first();
      await card.waitFor();
      const box = (await card.boundingBox())!;
      const y = box.y + box.height / 2;
      const scroll = page.locator('.dashboard-scroll');
      if (cdp) {
        await touch('touchStart', 160, y);
        await touch('touchMove', 157, y - 45);
        await touch('touchMove', 270, y - 60);
        await touch('touchEnd', 270, y - 60);
        assert.ok(await scroll.evaluate((el) => el.scrollTop > 0));
        assert.equal(await menu.count(), 0);
      }
      const before = await scroll.evaluate((el) => el.scrollTop);
      await touch('touchStart', 230, y);
      await touch('touchMove', 130, y - 10);
      await preview.waitFor();
      assert.equal(await scroll.evaluate((el) => el.scrollTop), before);
      await touch('touchEnd', 130, y - 10);
      await menu.waitFor();
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      await page.mouse.move(180, y);
      await page.mouse.down();
      await page.getByRole('toolbar', { name: 'Edit dashboard' }).waitFor();
      await page.mouse.up();
      await touch('touchStart', 1);
      await touch('touchMove', 110);
      assert.equal(await preview.count(), 0);
      await touch('touchEnd', 110);
      assert.equal(await menu.count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      client.close();
      await browser.close();
      await stopMockServer();
    }
  });
}

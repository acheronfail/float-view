import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';
import { swipeBack } from './support/edge-back.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: startup motion hands off immediately and stays dismissed on resume`, async () => {
    const endpoint = getMockBootstrap(await startMockServer(11002, { safetyDisclaimerAccepted: true }));
    const browser = await engine.launch();
    try {
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion });
        page.setDefaultTimeout(5000);
        if (name === 'chromium')
          await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
        await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
        let release!: () => void;
        const bootstrap = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/api/bootstrap', async (route) => {
          await bootstrap;
          await route.continue();
        });
        await page.goto(endpoint.origin);
        const loading = page.locator('#app-loading');
        await loading.waitFor();
        const rider = page.locator('#loading-symbol svg');
        const animations = await rider.evaluate((node) =>
          node
            .getAnimations({ subtree: true })
            .map((animation) => (animation as CSSAnimation).animationName)
            .sort()
        );
        assert.deepEqual(animations, reducedMotion === 'reduce' ? [] : ['rider-arrive', 'rider-balance', 'wheel-roll']);
        if (reducedMotion === 'no-preference') {
          const rolling = await rider.evaluate((node) => {
            const tread = node.querySelector('circle')!;
            const wheel = tread.getAnimations()[0]!;
            wheel.pause();
            wheel.currentTime = 0;
            const start = getComputedStyle(tread).strokeDashoffset;
            wheel.currentTime = Number(wheel.effect!.getTiming().duration) / 2;
            const moved = getComputedStyle(tread).strokeDashoffset !== start;
            wheel.play();
            return moved && getComputedStyle(tread).stroke !== 'none';
          });
          assert.ok(rolling, 'the visible tread moves underneath the deck');
        }

        // Hold the reveal mid-flight so the assertions don't race a real frame deadline.
        await page.addStyleTag({
          content:
            '#app-loading[inert], #app-loading[inert] #loading-symbol { animation-play-state: paused !important }',
        });
        release();
        await page.getByRole('heading', { name: 'Connect', exact: true }).waitFor();
        if (reducedMotion === 'reduce') {
          assert.equal(await loading.isHidden(), true);
        } else {
          assert.equal(await loading.isVisible(), true);
          const exit = await rider.evaluate((svg) => {
            const wrapper = svg.parentElement!;
            const departure = wrapper.getAnimations()[0]!;
            const scales = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
              departure.currentTime = Number(departure.effect!.getTiming().duration) * fraction;
              return new DOMMatrix(getComputedStyle(wrapper).transform).a;
            });
            return { scales, wheel: svg.querySelector('circle')!.getAnimations()[0]!.playState };
          });
          assert.equal(exit.wheel, 'running');
          assert.ok(
            exit.scales.every((scale, i) => !i || scale < exit.scales[i - 1]!),
            'no second growth on exit'
          );
          assert.equal(
            await loading.evaluate(
              (node) => node.hasAttribute('inert') && getComputedStyle(node).pointerEvents === 'none'
            ),
            true
          );
          assert.equal(await page.getByRole('status', { name: 'Loading Float View' }).count(), 0);
          await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
          assert.equal(await loading.isHidden(), true);
          await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
          assert.equal(await loading.isHidden(), true);
        }
        await page.close();
      }
    } finally {
      await browser.close();
      await stopMockServer();
    }
  });

  test(`${name}: surface motion, immediate focus transfer and reduced motion`, { timeout: 60_000 }, async () => {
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
      await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      page.setDefaultTimeout(5000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => server.send(raw));
        server.onMessage((raw) => {
          const message = JSON.parse(String(raw));
          // This tests confirmation motion, not admission against the mock's riding telemetry.
          const state = message.event === 'state.changed' ? message.data : message.result;
          if (state?.activeConnection?.refloatConfiguration)
            state.activeConnection.refloatConfiguration.writeBlockReason = null;
          if (message.result && 'writeBlockReason' in message.result) message.result.writeBlockReason = null;
          socket.send(JSON.stringify(message));
        });
      });
      await page.goto(`${endpoint.origin}/#/live`);
      const trigger = page.getByRole('button', { name: 'Board actions', exact: true });
      const actions = page.getByRole('dialog', { name: 'Board actions', exact: true });
      await trigger.waitFor();
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      );
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion });
        await trigger.focus();
        await page.keyboard.press('Enter');
        await actions.waitFor();
        assert.equal(await actions.evaluate((node) => node.contains(document.activeElement)), true);
        const animated = await actions.evaluate((node) =>
          node.getAnimations().some((animation) => Number(animation.effect?.getTiming().duration) === 220)
        );
        assert.equal(animated, reducedMotion === 'no-preference');
        // The menu closes before the feature surface opens; no second active modal.
        await actions.getByRole('button', { name: 'Board profile', exact: true }).focus();
        await page.keyboard.press('Enter');
        const panel = page.getByRole('dialog', { name: 'Board configuration', exact: true });
        await panel.waitFor();
        assert.equal(await actions.isVisible(), false);
        const done = panel.getByRole('button', { name: 'Done', exact: true });
        await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Done');
        assert.equal(await done.evaluate((node) => node === document.activeElement), true);
        const panelAnimated = await panel.evaluate((node) => node.getAnimations().length > 0);
        assert.equal(panelAnimated, reducedMotion === 'no-preference', 'feature panels use the shared motion policy');
        await page.keyboard.press('Escape');
        // Accessibility and keyboard focus transfer before the old pixels finish fading.
        await panel.waitFor({ state: 'hidden' });
        assert.equal(await trigger.evaluate((node) => node === document.activeElement), true);
        await page.keyboard.press('Enter');
        await actions.waitFor();
        await page.keyboard.press('Escape');
        await actions.waitFor({ state: 'hidden' });
      }
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await actions.getByRole('button', { name: 'Refloat config', exact: true }).focus();
      await page.keyboard.press('Enter');
      const editor = page.getByRole('dialog', { name: 'Configure Refloat', exact: true });
      const search = editor.getByRole('searchbox');
      const disclosure = editor.getByRole('button', { name: 'Section and search controls', exact: true });
      await disclosure.focus();
      await page.keyboard.press('Enter');
      await search.fill('Duty');
      await disclosure.focus();
      await page.keyboard.press('Enter');
      assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
      assert.equal(await disclosure.evaluate((node) => node === document.activeElement), true);
      // Reverse the disclosure while its exit is still running.
      await page.keyboard.press('Enter');
      await search.waitFor();
      assert.equal(await search.inputValue(), 'Duty');
      assert.equal(await search.evaluate((node) => !!node.closest('[inert]')), false);
      await editor.getByRole('spinbutton', { name: 'Duty Tiltback', exact: true }).fill('85');
      const write = editor.getByRole('button', { name: 'Write configuration', exact: true });
      await page.waitForFunction((node) => !(node as HTMLButtonElement).disabled, await write.elementHandle());
      await write.focus();
      await page.keyboard.press('Enter');
      const confirmation = page.getByRole('alertdialog', {
        name: 'Write persistent Refloat configuration?',
        exact: true,
      });
      await confirmation.waitFor();
      await page.keyboard.press('Escape');
      await confirmation.waitFor({ state: 'hidden' });
      // Reopen before the old confirmation's visual exit finishes.
      await page.waitForFunction((node) => !(node as HTMLButtonElement).disabled, await write.elementHandle());
      await write.focus();
      await page.keyboard.press('Enter');
      await confirmation.waitFor();
      assert.equal(await confirmation.count(), 1);
      assert.equal(await swipeBack(page, 'right'), true);
      await confirmation.waitFor({ state: 'hidden' });
      assert.equal(await editor.isVisible(), true);
      assert.equal(await write.isEnabled(), true, 'edge Back cancels the confirmation and leaves edits pending');
      await editor.getByRole('button', { name: 'Done', exact: true }).focus();
      await page.keyboard.press('Enter');
      await editor.waitFor({ state: 'hidden' });
      // Exercise rapid tab changes without retaining inert content or recreating a stale modal.
      await page.goto(`${endpoint.origin}/#/settings`);
      await page.getByRole('navigation', { name: 'Settings categories', exact: true }).waitFor();
      await page.getByRole('link', { name: 'sessions', exact: true }).click();
      await page.getByRole('link', { name: 'settings', exact: true }).click();
      await page.getByRole('navigation', { name: 'Settings categories', exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole('navigation', { name: 'Settings categories', exact: true })
          .evaluate((node) => !!node.closest('[inert]')),
        false
      );
      assert.deepEqual(errors, []);
    } finally {
      client.close();
      await browser.close();
      await stopMockServer();
    }
  });
}

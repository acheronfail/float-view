import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import {
  simulateInterruptedPrune,
  startMockServer,
  stopMockServer,
  getMockBootstrap,
} from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: batch preview counts skips and prevents empty confirmation`, { timeout: 60000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.goto(`${endpoint.origin}/#/sessions`);
      await page.locator('footer[aria-label="Session storage"]').waitFor();
      page.setDefaultTimeout(5000);
      await client.request('session.prune.start', { scope: 'one', sessionId: 'session-1', targetResolutionSeconds: 6 });
      await client.waitForState((s) => s.sessionOperation?.status === 'completed', { afterRevision: 0 });
      const open = async () => {
        await page.getByRole('button', { name: 'Session actions', exact: true }).tap();
        await page.getByRole('button', { name: 'Prune all', exact: true }).tap();
      };
      const dialog = page.getByRole('alertdialog', { name: 'Prune all sessions?' });
      const preview = async (seconds: number, eligible: number, skipped: number) => {
        const field = dialog.getByLabel('Target resolution');
        await field.fill(String(seconds));
        await field.blur();
        await dialog.getByRole('button', { name: 'Preview', exact: true }).tap();
        await dialog.getByText('Eligible sessions: ' + eligible, { exact: true }).waitFor();
        await dialog.getByText('Skipped sessions: ' + skipped, { exact: true }).waitFor();
        const confirm = dialog.getByRole('button', { name: 'Prune all', exact: true });
        assert.equal(await confirm.isEnabled(), eligible > 0);
        return confirm;
      };
      await open();
      const confirm = await preview(10, 1, 1);
      await dialog.getByText('Estimated space recoverable: 137.5 KB').waitFor();
      await confirm.tap();
      await dialog.waitFor({ state: 'hidden' });
      await client.waitForState(
        (s) =>
          s.sessionOperation?.scope === 'all' &&
          s.sessionOperation.kind === 'prune' &&
          s.sessionOperation.status === 'completed',
        { afterRevision: 0 }
      );
      const summary = page.getByRole('region', { name: 'Pruning summary' });
      await summary.getByText('1 session pruned, 0 unchanged.').waitFor();
      const dismiss = summary.getByRole('button', { name: 'Dismiss' });
      await dismiss.click({ button: 'right' });
      assert.equal(await summary.isVisible(), true);
      await dismiss.tap();
      await summary.waitFor({ state: 'hidden' });
      assert.equal((await client.request('session.get', { sessionId: 'session-1' })).prune.targetResolutionSeconds, 6);
      assert.equal((await client.request('session.get', { sessionId: 'session-2' })).prune.targetResolutionSeconds, 10);
      await open();
      await preview(5, 0, 2);
      await dialog.getByText(/No sessions can be pruned/).waitFor();
      await dialog.getByText('Estimated space recoverable: 0 B').waitFor();
      await preview(30, 2, 0);
      await client.request('session.delete', { sessionId: 'session-1' });
      await client.request('session.delete', { sessionId: 'session-2' });
      await preview(10, 0, 0);
      await dialog.getByText('There are no completed sessions to prune.').waitFor();
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
  test(`${name}: interrupted batches wait for a touch or keyboard decision`, { timeout: 60000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.goto(`${endpoint.origin}/#/sessions`);
      await page.locator('footer[aria-label="Session storage"]').waitFor();
      for (const resume of [false, true]) {
        const batch = { scope: 'all' as const, targetResolutionSeconds: 10 };
        const preview = await client.request('session.prune.preview', batch);
        await client.request('session.prune.start', { ...batch, previewOperationId: preview.operation.operationId });
        simulateInterruptedPrune();
        const decision = page.getByRole('region', { name: 'Interrupted pruning' });
        await decision.waitFor();
        const action = decision.getByRole('button', { name: resume ? 'Resume pruning' : 'Stop pruning' });
        await action.click({ button: 'right' });
        assert.equal((await client.request('state.get', {})).sessionOperation?.status, 'awaitingResume');
        if (resume) {
          await action.focus();
          await page.keyboard.press('Enter');
        } else await action.tap();
        await decision.waitFor({ state: 'hidden' });
        await client.waitForState((s) => s.sessionOperation?.status === (resume ? 'completed' : 'cancelled'), {
          afterRevision: 0,
        });
      }
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
  test(`${name}: prune cleanup progress supports touch and keyboard cancellation`, { timeout: 60_000 }, async () => {
    const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      // Hold the final mock phase on screen to represent a large ride's longer
      // cleanup. Requests and cancellation still use the real mock transport.
      await page.routeWebSocket(endpoint.webSocketUrl, (socket) => {
        const server = socket.connectToServer();
        server.onMessage((message) => {
          const value = JSON.parse(String(message));
          const operation = value.event === 'state.changed' ? value.data?.sessionOperation : undefined;
          if (operation?.kind === 'prune' && operation.status === 'completed') operation.status = 'reclaiming';
          socket.send(JSON.stringify(value));
        });
      });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      await page.goto(`${endpoint.origin}/#/sessions`);
      await page.locator('footer[aria-label="Session storage"]').waitFor();
      for (const activation of ['touch', 'keyboard']) {
        await client.request('session.prune.start', {
          scope: 'one',
          sessionId: 'session-1',
          targetResolutionSeconds: 5,
        });
        const status = page.getByRole('status').filter({ hasText: 'Reclaiming space…' });
        await status.waitFor();
        const cancel = status.locator('..').getByRole('button', { name: 'Cancel', exact: true });
        await cancel.click({ button: 'right' });
        assert.equal(await status.isVisible(), true);
        if (activation === 'touch') await cancel.tap();
        else {
          await cancel.focus();
          await page.keyboard.press('Enter');
        }
        await status.waitFor({ state: 'hidden' });
        assert.equal((await client.request('state.get', {})).sessionOperation?.status, 'cancelled');
        const summary = page.getByRole('region', { name: 'Pruning summary' });
        await summary.getByText('Pruning cancelled').waitFor();
        await summary.getByRole('button', { name: 'Dismiss' }).focus();
        await page.keyboard.press('Enter');
        await summary.waitFor({ state: 'hidden' });
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

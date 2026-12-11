import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { ConformanceClient } from '../src/client.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { canonicalCanBms, softwareBmsScenarios } from '../fixture/scenarios.ts';
import { makeDirectTarget } from '../targets/direct.ts';
import { dragFromControl } from './support/drag-from-control.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
const bms = { ...canonicalCanBms, canId: undefined };
const board = {
  ...softwareBmsScenarios['standalone-direct-vbms'].board,
  advertisedName: 'VBMS32',
  transport: bms.firmware,
  localBms: bms,
};

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: save, rename and reconnect to a standalone VBMS32`, { timeout: 90_000 }, async () => {
    const storageRoot = await mkdtemp(join(tmpdir(), 'float-view-saved-bms-'));
    const assembler = new FrameAssembler();
    const requests: number[][] = [];
    const target = makeDirectTarget({
      storageRoot,
      board,
      onWrite: (bytes) => requests.push(...assembler.append(bytes).map((payload) => [...payload])),
      onSpeech: () => assert.fail('A standalone BMS must not announce ride telemetry'),
    });
    const browser = await engine.launch().catch(async (error) => {
      await rm(storageRoot, { recursive: true, force: true });
      throw error;
    });
    let client: ConformanceClient | undefined;
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(10_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      async function start() {
        const endpoint = await target.start();
        if (name === 'chromium')
          await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
        await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
        client = await ConformanceClient.open(endpoint.url, endpoint.origin);
        return { endpoint, client };
      }
      async function screenshot(label: string) {
        const directory = process.env.FLOAT_VIEW_SCREENSHOT_DIR;
        if (name !== 'chromium' || !directory) return;
        await mkdir(directory, { recursive: true });
        await page.screenshot({ path: join(directory, `${label}.png`) });
      }
      const heading = (text: string) => page.getByRole('heading', { name: text, exact: true });
      const row = (text: string) => page.getByRole('button', { name: new RegExp(text) });
      const menu = () => page.getByRole('button', { name: 'BMS actions', exact: true });
      const action = (text: string) => page.getByRole('button', { name: text, exact: true });
      const prompt = page.getByRole('dialog', { name: 'Connect to VBMS32?', exact: true });
      const dialog = page.getByRole('dialog', { name: 'Rename BMS' });
      const input = dialog.getByRole('textbox', { name: 'Display name' });
      const attached = page.getByRole('region', { name: 'BMS status' }).getByText(/^attached$/i);
      async function disconnect() {
        await menu().click();
        await action('Disconnect').click();
      }
      const initial = await start();
      const state = await initial.client.request('state.get', {});
      await initial.client.request('settings.update', {
        expectedRevision: state.settings.revision,
        patch: { safetyDisclaimerAccepted: true },
      });

      await page.goto(`${initial.endpoint.origin}/#/`);
      await page.getByRole('heading', { name: 'Discovered devices', exact: true }).waitFor();
      await page.getByText('Ready to scan', { exact: true }).waitFor();
      const nearby = row('VBMS32');
      const cancel = prompt.getByRole('button', { name: 'Cancel', exact: true });
      await nearby.press('Enter');
      await cancel.waitFor();
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Cancel');
      await page.keyboard.press('Escape');
      await prompt.waitFor({ state: 'hidden' });
      assert.equal(await nearby.evaluate((element) => element === document.activeElement), true);
      await nearby.tap();
      await cancel.tap();
      await prompt.waitFor({ state: 'hidden' });
      assert.equal((await initial.client.request('state.get', {})).activeConnection, null);

      await nearby.click();
      await prompt.getByRole('button', { name: 'Connect once', exact: true }).tap();
      await attached.waitFor();
      const guest = await initial.client.request('state.get', {});
      assert.equal(guest.activeConnection?.savedDeviceId, null);
      assert.equal(guest.activeConnection?.activeSession, null);
      assert.equal(guest.savedDevices.length, 0);
      await menu().click();
      await action('Disconnect').waitFor();
      assert.equal(await action('Rename BMS').count(), 0);
      await action('Disconnect').click();

      await row('VBMS32').click();
      const save = prompt.getByRole('button', { name: 'Save and connect' });
      await save.waitFor();
      await screenshot('01-save-and-connect');
      await save.tap();
      await attached.waitFor();
      await heading('VBMS32').waitFor();
      const saved = await initial.client.request('state.get', {});
      const entry = saved.savedDevices[0]!;
      assert.equal(entry.deviceKind, 'bms');
      assert.equal(saved.activeConnection?.savedDeviceId, entry.savedDeviceId);
      assert.equal(saved.activeConnection?.controllerConnection, null);
      assert.equal(saved.activeConnection?.activeSession, null);
      assert.equal(entry.summary.sessionCount, 0);

      await menu().tap();
      await action('Rename BMS').waitFor();
      assert.equal(await action('Configuration').count(), 1);
      await screenshot('02-saved-bms-actions');
      await action('Rename BMS').tap();
      await input.fill('Trail Pack');
      await screenshot('03-rename-bms');
      const saveName = dialog.getByRole('button', { name: 'Save name' });
      await saveName.click({ button: 'right' });
      await dragFromControl(saveName);
      assert.equal((await initial.client.request('state.get', {})).savedDevices[0]?.revision, entry.revision);
      await saveName.tap();
      await heading('Trail Pack').waitFor();
      await screenshot('04-renamed-bms');

      await disconnect();
      await row('Trail Pack').waitFor();
      await page.getByText('Saved BMS', { exact: true }).waitFor();
      await screenshot('05-saved-bms-on-connect');
      await page.getByRole('link', { name: /^sessions$/i }).click();
      await page.getByRole('region', { name: 'Saved boards' }).waitFor();
      assert.equal(await page.getByRole('link', { name: /Trail Pack/ }).count(), 0);

      // Recreate the process, preserving only its app-owned storage.
      await page.goto('about:blank');
      initial.client.close();
      await target.stop();
      const restarted = await start();
      await page.goto(`${restarted.endpoint.origin}/#/`);
      await row('Trail Pack').tap();
      await attached.waitFor();
      await heading('Trail Pack').waitFor();
      assert.equal(await prompt.count(), 0);
      const reconnected = await restarted.client.request('state.get', {});
      assert.equal(reconnected.activeConnection?.savedDeviceId, entry.savedDeviceId);
      assert.equal(reconnected.activeConnection?.activeSession, null);
      assert.equal(reconnected.savedDevices.length, 1);
      await screenshot('06-reconnected-with-alias');

      await menu().click();
      await action('Rename BMS').click();
      await input.fill('Cancelled name');
      await input.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await heading('Trail Pack').waitFor();
      await menu().click();
      await action('Rename BMS').click();
      await input.fill('');
      await screenshot('07-clear-custom-name');
      await input.press('Enter');
      await heading('VBMS32').waitFor();
      assert.equal((await restarted.client.request('state.get', {})).savedDevices[0]?.customDisplayName, null);
      await disconnect();
      await row('VBMS32').waitFor();
      assert.equal(await row('Trail Pack').count(), 0);
      await page.getByText('Ready to scan', { exact: true }).waitFor();
      await screenshot('08-bluetooth-name-restored');
      assert.ok(requests.some(([command]) => command === 96));
      assert.ok(requests.filter(([command]) => command === 0).length >= 3);
      assert.ok(requests.every(([command, ...tail]) => tail.length === 0 && (command === 0 || command === 96)));
      assert.deepEqual(errors, []);
    } finally {
      client?.close();
      await browser.close();
      await target.stop();
      await rm(storageRoot, { recursive: true, force: true });
    }
  });
}

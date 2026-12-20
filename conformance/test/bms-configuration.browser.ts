import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { BmsConfigurationModel, bmsConfigurationFixtures, ennoidSettings } from '../fixture/bms-configuration.ts';
import { FrameAssembler } from '../fixture/frame.ts';
import { canonicalCanBms, softwareBmsScenarios } from '../fixture/scenarios.ts';
import { ConformanceClient } from '../src/client.ts';
import { makeDirectTarget } from '../targets/direct.ts';
import { ennoidNode } from './support/ennoid.ts';
import { dragFromControl } from './support/drag-from-control.ts';

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: standalone BMS uses the shared configuration editor`, { timeout: 120_000 }, async () => {
    const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
    const storageRoot = await mkdtemp(join(tmpdir(), 'float-view-bms-settings-'));
    const model = new BmsConfigurationModel('6.06');
    const localBms = { ...canonicalCanBms, canId: undefined, settings: model };
    const board = {
      ...softwareBmsScenarios['standalone-direct-vbms'].board,
      advertisedName: 'VBMS32',
      transport: localBms.firmware,
      localBms,
    };
    const assembler = new FrameAssembler();
    const requests: Uint8Array[] = [];
    const target = makeDirectTarget({
      storageRoot,
      board,
      onWrite: (bytes) => requests.push(...assembler.append(bytes)),
      onSpeech: () => assert.fail('Standalone configuration must not announce ride telemetry'),
    });
    const browser = await engine.launch().catch(async (error) => {
      await rm(storageRoot, { recursive: true, force: true });
      throw error;
    });
    let client: ConformanceClient | undefined;
    try {
      const endpoint = await target.start();
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(15_000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      const state = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: state.settings.revision,
        patch: { safetyDisclaimerAccepted: true },
      });
      await page.goto(`${endpoint.origin}/#/`);
      await page.getByRole('button', { name: /VBMS32/ }).tap();
      await page.getByRole('button', { name: 'Connect once', exact: true }).tap();
      await page.getByText(/^attached$/i).waitFor();
      assert.ok(requests.every((packet) => [0, 96].includes(packet[0]!)));

      async function screenshot(label: string) {
        const directory = process.env.FLOAT_VIEW_SCREENSHOT_DIR;
        if (!directory || name !== 'chromium') return;
        await mkdir(directory, { recursive: true });
        await page.screenshot({ path: join(directory, `${label}.png`) });
      }
      const menu = page.getByRole('button', { name: 'BMS actions', exact: true });
      const shortcut = page.getByRole('button', { name: 'Configure BMS', exact: true });
      const editor = page.getByRole('dialog', { name: 'Configure BMS', exact: true });
      await shortcut.click({ button: 'right' });
      await dragFromControl(shortcut);
      assert.equal(await editor.count(), 0);
      assert.ok(requests.every((packet) => [0, 96].includes(packet[0]!)));
      await shortcut.press('Enter');
      await editor.getByRole('heading', { name: 'General · CAN' }).waitFor();
      await editor.getByRole('button', { name: 'Done', exact: true }).press('Enter');
      await editor.waitFor({ state: 'hidden' });
      await shortcut.and(page.locator(':focus')).waitFor();
      const open = page.getByRole('button', { name: 'Configuration', exact: true });
      await menu.tap();
      await screenshot('01-bms-menu');
      await open.click({ button: 'right' });
      await dragFromControl(open);
      assert.equal(await page.getByRole('heading', { name: 'Configure BMS' }).count(), 0);
      await open.press('Enter');
      await editor.waitFor();
      await editor.getByRole('button', { name: 'Done', exact: true }).press('Enter');
      await editor.waitFor({ state: 'hidden' });
      await shortcut.tap();
      await editor.getByRole('heading', { name: 'General · CAN' }).waitFor();
      const summary = (await client.request('state.get', {})).activeConnection?.bmsConfiguration;
      assert.ok(summary?.currentLoaded);
      assert.equal(summary.packageVersion, '6.06');
      assert.equal(summary.schemaFingerprint, bmsConfigurationFixtures['6.06'].fingerprint);

      const configure = page.getByRole('button', { name: 'Section and search controls' });
      await configure.tap();
      const section = page.getByRole('combobox', { name: 'Section' });
      await section.selectOption({ label: 'Charging' });
      await page.getByRole('heading', { name: 'General · Charging' }).waitFor();
      await screenshot('02-bms-charging');
      await section.selectOption({ label: 'Bluetooth' });
      await page.getByRole('heading', { name: 'General · Bluetooth' }).waitFor();
      const deviceName = page.getByRole('textbox', { name: 'Name', exact: true });
      await deviceName.waitFor();
      assert.equal(await deviceName.inputValue(), 'TrailBMS');
      await screenshot('03-bms-bluetooth');
      const search = page.getByRole('searchbox', { name: 'Search this section' });
      await search.fill('pin code');
      await page.getByRole('spinbutton', { name: 'Bluetooth Pin Code' }).waitFor();
      assert.equal(await deviceName.count(), 0);
      await search.clear();
      await page.getByRole('button', { name: 'Show help for Name', exact: true }).tap();
      const help = page.getByRole('dialog', { name: 'Name', exact: true });
      await help.getByRole('button', { name: 'Done', exact: true }).press('Enter');
      await help.waitFor({ state: 'hidden' });
      await deviceName.fill('BenchBMS');
      const review = page.getByRole('button', { name: 'Write configuration', exact: true });
      await review.tap();
      const dialog = page.getByRole('alertdialog', { name: 'Write persistent BMS configuration?' });
      await dialog.getByRole('listitem').filter({ hasText: 'TrailBMS → BenchBMS' }).waitFor();
      await screenshot('04-bms-write-review');
      assert.equal(model.writes, 0);
      await dialog.getByRole('button', { name: 'Write and verify' }).press('Enter');
      await page.getByText('BMS configuration written and verified.', { exact: true }).waitFor();
      const written = requests.find((packet) => packet[0] === 95);
      assert.equal(Buffer.from(written!.subarray(2)).toString('hex'), bmsConfigurationFixtures['6.06'].write);
      assert.equal(model.writes, 1);
      assert.ok(requests.slice(requests.indexOf(written!) + 1).some((packet) => packet[0] === 93));

      model.writeMode = 'ignore';
      await deviceName.fill('OtherBMS');
      await review.tap();
      await dialog.getByRole('button', { name: 'Write and verify' }).tap();
      await page.getByText('The BMS reported different values after writing.').waitFor();
      assert.equal(await deviceName.inputValue(), 'BenchBMS');
      assert.equal(model.writes, 2);
      await screenshot('05-bms-readback-difference');
      await page.getByRole('button', { name: 'Read defaults' }).tap();
      await page.getByText('Firmware defaults', { exact: true }).waitFor();
      assert.equal(await deviceName.inputValue(), 'VESC BMS');
      assert.equal(model.writes, 2);
    } finally {
      client?.close();
      await browser.close();
      await target.stop();
      await rm(storageRoot, { recursive: true, force: true });
    }
  });

  test(`${name}: ENNOID sensor switches and firmware defaults`, { timeout: 90_000 }, async () => {
    const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
    const model = new BmsConfigurationModel(ennoidSettings['6.05']!);
    const localBms = ennoidNode('ENNOID-XLITE-24-V4', 5, true, model);
    const board = {
      ...softwareBmsScenarios['standalone-direct-vbms'].board,
      advertisedName: 'ENNOID',
      transport: localBms.firmware,
      localBms,
    };
    const target = makeDirectTarget({ board, onSpeech: () => assert.fail('Unexpected speech') });
    const browser = await engine.launch();
    let client: ConformanceClient | undefined;
    try {
      const endpoint = await target.start();
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(12000);
      if (name === 'chromium')
        await page.context().grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await page.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      const state = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: state.settings.revision,
        patch: { safetyDisclaimerAccepted: true },
      });
      await page.goto(`${endpoint.origin}/#/`);
      await page.getByRole('button', { name: /ENNOID/ }).tap();
      await page.getByRole('button', { name: 'Connect once', exact: true }).tap();
      await page.getByRole('button', { name: 'Configure BMS', exact: true }).tap();
      const editor = page.getByRole('dialog', { name: 'Configure BMS', exact: true });
      await editor.getByRole('heading', { name: 'General · General' }).waitFor();
      await editor.getByRole('button', { name: 'Section and search controls' }).tap();
      await editor.getByRole('combobox', { name: 'Section' }).selectOption({ label: 'Temperature' });
      const first = editor.getByRole('switch', { name: 'IC 1', exact: true });
      await first.click({ button: 'right' });
      assert.equal(await first.getAttribute('aria-checked'), 'false');
      await first.tap();
      await editor.getByRole('switch', { name: 'IC 2', exact: true }).press('Space');
      const review = editor.getByRole('button', { name: 'Write configuration' });
      await review.tap();
      const dialog = page.getByRole('alertdialog', { name: 'Write persistent BMS configuration?' });
      await dialog.getByText(/None → IC 1, IC 2/).waitFor();
      assert.equal(model.writes, 0);
      await dialog.getByRole('button', { name: 'Write and verify' }).tap();
      await page.getByText('BMS configuration written and verified.', { exact: true }).waitFor();
      assert.equal(model.writes, 1);
      await editor.getByRole('button', { name: 'Read defaults' }).tap();
      await editor.getByText('Firmware defaults', { exact: true }).waitFor();
      await review.tap();
      await dialog.getByText(/IC 1, IC 2 → None/).waitFor();
      await dialog.getByRole('button', { name: 'Cancel' }).tap();
      assert.equal(model.writes, 1);
    } finally {
      client?.close();
      await browser.close();
      await target.stop();
    }
  });
}

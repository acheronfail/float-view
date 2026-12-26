import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium, webkit, type Locator } from 'playwright';
import { startMockServer, stopMockServer, getMockBootstrap } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';

const html = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(
    `${name}: Tune presets save reliably and confirm all switches with differences by touch or keyboard`,
    { timeout: 60000 },
    async () => {
      const port = await startMockServer(11002, { safetyDisclaimerAccepted: true, deferRefloatSchema: true });
      const endpoint = getMockBootstrap(port);
      const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
      const browser = await engine.launch();
      try {
        await client.request('bluetooth.requestPermission', {});
        await client.request('bluetooth.scan', { timeoutMs: 100 });
        const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: scan.discoveredDevices[0]!.deviceId,
          trackingMode: 'saved',
        });
        await client.waitForState(
          (s) =>
            s.activeConnection?.state === 'ready' &&
            s.activeConnection.refloatConfiguration?.availability === 'deferred'
        );
        const context = await browser.newContext({ viewport: { width: 390, height: 700 }, hasTouch: true });
        if (name === 'chromium') await context.grantPermissions(['local-network-access'], { origin: endpoint.origin });
        await context.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
        let rideState: 'idle' | 'riding' | 'unknown' = 'riding';
        let failMethod: string | null = null;
        let creates = 0;
        let applies = 0;
        let updates = 0;
        const configurationRequests: string[] = [];
        let changedHeadlightRead = false;
        let routeChanged = false;
        let manyDifferences = false;
        await context.routeWebSocket('**/api/ws?*', (socket) => {
          const server = socket.connectToServer();
          server.onMessage((raw) => {
            const message = JSON.parse(String(raw));
            if (changedHeadlightRead && message.result?.source === 'current') {
              message.result.values['leds.headlights_on'] = { type: 'boolean', value: false };
            }
            if (manyDifferences && message.result?.tuneId && message.result.values) {
              for (const value of Object.values(message.result.values) as Array<{ type: string; value: unknown }>) {
                if (typeof value.value === 'number') value.value += 1;
                else if (typeof value.value === 'boolean') value.value = !value.value;
              }
            }
            // The standard mock has two tunable fields. Expand only this preview
            // fixture to exercise long comparisons without persisting synthetic settings.
            if (manyDifferences && message.result?.fields) {
              message.result.fields = message.result.fields.flatMap(
                (field: { tunable: boolean; name: string; label: string }) =>
                  field.tunable
                    ? [
                        field,
                        ...Array.from({ length: 12 }, (_, index) => ({
                          ...field,
                          name: `${field.name}.preview-${index}`,
                          label: `${field.label} ${index + 1}`,
                        })),
                      ]
                    : [field]
              );
            }
            if (manyDifferences && message.result?.values) {
              for (const key of ['leds.on', 'leds.headlights_on']) {
                if (!message.result.values[key]) continue;
                for (let index = 0; index < 12; index++) {
                  message.result.values[`${key}.preview-${index}`] = message.result.values[key];
                }
              }
            }
            const state = message.event === 'state.changed' ? message.data : message.result;
            if (routeChanged && state?.activeConnection) {
              state.activeConnection.controllerConnection = { kind: 'can', canId: 127 };
            }
            if (state?.activeConnection?.latestSample) {
              state.activeConnection.latestSample.rideState = rideState;
              state.activeConnection.latestSample.packageState = rideState === 'riding' ? 'running' : 'ready';
            }
            socket.send(JSON.stringify(message));
          });
          socket.onMessage((raw) => {
            const request = JSON.parse(String(raw));
            if (request.method.startsWith('refloat.configuration.') || request.method === 'refloat.tune.refresh')
              configurationRequests.push(request.method);
            if (request.method === 'refloat.tune.capture') {
              if ('tuneId' in request.params) updates++;
              else creates++;
            }
            if (request.method === 'refloat.tune.apply') applies++;
            if (request.method === failMethod) {
              socket.send(
                JSON.stringify({
                  id: request.id,
                  error: { code: 'invalid_state', message: 'Preset test failure' },
                })
              );
              return;
            }
            server.send(raw);
          });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(`${endpoint.origin}/`);
        await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
        await page.getByRole('button', { name: 'Tunes…', exact: true }).tap();
        await page.getByText('No saved tunes.', { exact: true }).waitFor();
        const screenshots = new URL('../generated/tune-library/', import.meta.url);
        await mkdir(screenshots, { recursive: true });
        await page.screenshot({
          animations: 'disabled',
          path: fileURLToPath(new URL(`${name}-empty-list.png`, screenshots)),
        });
        await page.getByRole('button', { name: 'Save tune', exact: true }).tap();
        const dialog = page.getByRole('alertdialog', { name: 'Save current tune' });
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Base');
        const save = dialog.getByRole('button', { name: 'Save tune', exact: true });
        await save.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
        await save.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
        assert.equal(creates, 0);
        failMethod = 'refloat.tune.capture';
        await save.tap();
        await dialog.getByRole('alert').waitFor();
        assert.equal(await dialog.getByRole('alert').textContent(), 'Preset test failure');
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll('[role="alertdialog"] button')).some(
            (button) => button.textContent === 'Save tune' && !button.hasAttribute('disabled')
          )
        );
        assert.equal(await dialog.getByRole('textbox', { name: 'Name', exact: true }).inputValue(), 'Base');
        failMethod = null;
        await save.focus();
        await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: /^Base.*Active/ }).waitFor();
        assert.equal(creates, 2, 'keyboard/touch activation duplicated a save');
        assert.equal(configurationRequests.length, 0);
        assert.equal(
          (await client.request('state.get', {})).activeConnection?.refloatConfiguration?.availability,
          'deferred'
        );
        await page.reload();
        await page.getByRole('button', { name: /^Base.*Active/ }).waitFor();

        await client.request('refloat.configuration.open', {});
        const current = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
        const listed = await client.request('refloat.tune.list', { identity: current.identity, limit: 50 });
        const base = await client.request('refloat.tune.get', { tuneId: listed.items[0]!.tuneId });
        await client.request('refloat.tune.create', {
          name: 'Cruise',
          description: null,
          identity: current.identity,
          sourceRevision: current.revision,
          values: { ...base.values, 'leds.on': { type: 'boolean', value: false } },
        });
        await client.waitForState((state) => state.activeConnection?.latestSample?.rideState === 'riding');
        await page.reload();
        const cruise = page.getByRole('button', { name: /^Cruise/ });
        await cruise.waitFor();
        await cruise.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
        await cruise.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
        assert.equal(applies, 0);
        await cruise.scrollIntoViewIfNeeded();
        const bounds = await cruise.boundingBox();
        assert.ok(bounds);
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        await cruise.evaluate((element) => {
          element.addEventListener(
            'pointerdown',
            (event) => {
              element.setAttribute('data-test-pointer-id', String((event as PointerEvent).pointerId));
            },
            { once: true }
          );
        });
        await page.mouse.move(x, y);
        await page.mouse.down();
        await cruise.dispatchEvent('pointercancel', {
          pointerId: Number(await cruise.getAttribute('data-test-pointer-id')),
        });
        await page.mouse.up();
        assert.equal(applies, 0);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 25);
        await page.mouse.up();
        assert.equal(applies, 0, 'scrolling must not apply a Tune');
        await cruise.focus();
        await page.keyboard.press('Enter');
        const applyDialog = page.getByRole('alertdialog', { name: 'Apply Cruise?', exact: true });
        await applyDialog.getByText(/cut out momentarily/).waitFor();
        await applyDialog.getByText('1 setting will change', { exact: true }).waitFor();
        assert.match(
          (await applyDialog.getByRole('list', { name: 'Tune differences' }).textContent()) ?? '',
          /On\s*→\s*Off/s
        );
        await page.screenshot({
          animations: 'disabled',
          path: fileURLToPath(new URL(`${name}-apply-confirmation.png`, screenshots)),
        });
        assert.equal(applies, 0, 'opening confirmation must not write to the board');
        await applyDialog.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await applyDialog.waitFor({ state: 'hidden' });
        assert.equal(applies, 0, 'cancelling must not write to the board');
        await cruise.tap();
        const confirmApply = applyDialog.getByRole('button', { name: 'Apply tune', exact: true });
        await confirmApply.waitFor();
        await confirmApply.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
        await confirmApply.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
        assert.equal(applies, 0, 'non-primary pointers must not confirm');
        rideState = 'unknown';
        await applyDialog.getByRole('alert').waitFor();
        assert.equal(await confirmApply.isDisabled(), true, 'unsafe state changes must block confirmation');
        assert.equal(await confirmApply.evaluate((element) => getComputedStyle(element).opacity), '0.5');
        rideState = 'riding';
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll('[role="alertdialog"] button')).some(
            (button) => button.textContent === 'Apply tune' && !button.hasAttribute('disabled')
          )
        );
        await confirmApply.focus();
        await page.keyboard.press('Enter');
        await applyDialog.waitFor({ state: 'hidden' });
        await page.getByRole('status').filter({ hasText: 'Cruise applied.' }).waitFor();
        assert.equal(applies, 1, 'keyboard activation must apply a Tune once while riding');
        assert.equal(await page.getByRole('alertdialog').count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Apply preset', exact: true }).count(), 0);
        const applied = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
        assert.deepEqual(applied.values['leds.on'], { type: 'boolean', value: false });
        await cruise.tap();
        await page.getByRole('button', { name: /^Cruise.*Active/ }).waitFor();
        const matching = page.getByRole('alertdialog', { name: 'Cruise is already active', exact: true });
        await matching
          .getByText('This saved tune already matches the board’s current tune.', { exact: true })
          .waitFor();
        assert.equal(await matching.getByRole('button', { name: 'Apply tune', exact: true }).count(), 0);
        assert.equal(await matching.getByRole('button', { name: 'Cancel', exact: true }).count(), 0);
        assert.equal(await matching.getByText(/cut out momentarily|Replace the board/).count(), 0);
        assert.equal(applies, 1, 'tapping the active Tune must not rewrite it');
        await page.screenshot({
          animations: 'disabled',
          path: fileURLToPath(new URL(`${name}-already-active.png`, screenshots)),
        });
        const done = matching.getByRole('button', { name: 'Done', exact: true });
        assert.equal(await done.evaluate((element) => element === document.activeElement), true);
        await done.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
        await done.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
        assert.equal(await matching.isVisible(), true);
        await done.tap();
        await matching.waitFor({ state: 'hidden' });
        assert.equal(await cruise.evaluate((element) => element === document.activeElement), true);
        await page.keyboard.press('Enter');
        await matching.waitFor();
        await matching.getByRole('button', { name: 'Done', exact: true }).focus();
        await page.keyboard.press('Enter');
        await matching.waitFor({ state: 'hidden' });
        await cruise.tap();
        await matching.waitFor();
        await page.keyboard.press('Escape');
        await matching.waitFor({ state: 'hidden' });
        assert.equal(applies, 1, 'dismissing matching Tune feedback must never apply');
        assert.equal(await cruise.evaluate((element) => element === document.activeElement), true);
        await page.getByRole('button', { name: /^Base/ }).tap();
        const baseApply = page.getByRole('alertdialog', { name: 'Apply Base?', exact: true });
        await baseApply.getByRole('button', { name: 'Apply tune', exact: true }).tap();
        await baseApply.waitFor({ state: 'hidden' });
        await page.getByRole('status').filter({ hasText: 'Base applied.' }).waitFor();
        rideState = 'idle';
        assert.equal(applies, 2, 'confirmed touch must switch back to the saved Tune');
        failMethod = 'refloat.configuration.read';
        await cruise.tap();
        await applyDialog.getByRole('alert').filter({ hasText: 'Preset test failure' }).waitFor();
        assert.equal(applies, 2, 'failed preview reads must not apply');
        failMethod = null;
        await applyDialog.getByRole('button', { name: 'Retry read', exact: true }).tap();
        await applyDialog.getByText('1 setting will change', { exact: true }).waitFor();
        assert.equal(
          await applyDialog.getByText(/cut out momentarily/).count(),
          0,
          'idle confirmation needs no riding warning'
        );
        changedHeadlightRead = true;
        await confirmApply.tap();
        await applyDialog.getByRole('alert').filter({ hasText: 'Review the updated differences' }).waitFor();
        await applyDialog.getByText('2 settings will change', { exact: true }).waitFor();
        assert.equal(applies, 2, 'changed board values must be reviewed without a write');
        changedHeadlightRead = false;
        await confirmApply.tap();
        await applyDialog.getByText('1 setting will change', { exact: true }).waitFor();
        assert.equal(applies, 2);
        failMethod = 'refloat.tune.apply';
        await confirmApply.tap();
        await applyDialog.getByRole('alert').filter({ hasText: 'Preset test failure' }).waitFor();
        assert.equal(applies, 3);
        assert.equal(await page.getByRole('button', { name: /^Cruise.*Active/ }).count(), 0);
        failMethod = null;
        await confirmApply.tap();
        await applyDialog.waitFor({ state: 'hidden' });
        await page.getByRole('status').filter({ hasText: 'Cruise applied.' }).waitFor();
        assert.equal(applies, 4, 'an explicit retry must apply once');
        configurationRequests.length = 0;
        await page.getByRole('button', { name: 'Options for Base', exact: true }).tap();
        await page.getByRole('button', { name: 'Overwrite', exact: true }).tap();
        const overwrite = page.getByRole('alertdialog', { name: 'Overwrite Base?', exact: true });
        await overwrite.getByText('1 setting will change', { exact: true }).waitFor();
        const differences = overwrite.getByRole('list', { name: 'Tune differences' });
        assert.match((await differences.textContent()) ?? '', /On\s*→\s*Off/s);
        await overwrite.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await overwrite.waitFor({ state: 'hidden' });
        assert.equal(updates, 0);
        await page.getByRole('button', { name: 'Options for Base', exact: true }).tap();
        await page.getByRole('button', { name: 'Overwrite', exact: true }).tap();
        const confirmOverwrite = overwrite.getByRole('button', { name: 'Overwrite', exact: true });
        await overwrite.getByText('1 setting will change', { exact: true }).waitFor();
        await client.request('refloat.tune.refresh', {});
        await confirmOverwrite.tap();
        await overwrite.getByRole('alert').filter({ hasText: 'refresh Tunes' }).waitFor();
        assert.equal(updates, 1);
        assert.deepEqual(await client.request('refloat.tune.get', { tuneId: base.tuneId }), base);
        await overwrite.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await overwrite.waitFor({ state: 'hidden' });
        updates = 0;
        await page.reload();
        await page.getByRole('button', { name: 'Options for Base', exact: true }).tap();
        await page.getByRole('button', { name: 'Overwrite', exact: true }).tap();
        await overwrite.getByText('1 setting will change', { exact: true }).waitFor();
        await confirmOverwrite.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
        await confirmOverwrite.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
        assert.equal(updates, 0);
        failMethod = 'refloat.tune.capture';
        await confirmOverwrite.tap();
        await overwrite.getByRole('alert').waitFor();
        assert.equal(await overwrite.getByRole('alert').textContent(), 'Preset test failure');
        assert.deepEqual(await client.request('refloat.tune.get', { tuneId: base.tuneId }), base);
        failMethod = null;
        await confirmOverwrite.focus();
        await page.keyboard.press('Enter');
        await overwrite.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: /^Base.*Active/ }).waitFor();
        const overwritten = await client.request('refloat.tune.get', { tuneId: base.tuneId });
        assert.equal(overwritten.revision, base.revision + 1);
        assert.equal(overwritten.name, base.name);
        assert.equal(overwritten.description, base.description);
        assert.deepEqual(overwritten.identity, base.identity);
        assert.deepEqual(overwritten.values['leds.on'], { type: 'boolean', value: false });
        assert.equal(creates, 2, 'overwrite must not create a new tune');
        assert.equal(configurationRequests.length, 0);
        assert.equal(updates, 2, 'one failed and one successful overwrite should be sent');
        assert.equal(applies, 4, 'overwriting a preset must not write to the board');
        const savedMessage = page.getByRole('status').filter({ hasText: 'Base saved.' });
        await savedMessage.waitFor();
        const messageBounds = await savedMessage.boundingBox();
        const saveButtonBounds = await page.getByRole('button', { name: 'Save tune', exact: true }).boundingBox();
        assert.ok(messageBounds && saveButtonBounds);
        assert.ok(
          saveButtonBounds.y - messageBounds.y - messageBounds.height >= 11,
          'save feedback must have space below it'
        );
        await page.locator('[role="alertdialog"]').waitFor({ state: 'detached' });
        await page.screenshot({
          animations: 'disabled',
          path: fileURLToPath(new URL(`${name}-overwrite-saved.png`, screenshots)),
        });
        await page.getByRole('button', { name: 'Options for Base', exact: true }).tap();
        await page.getByRole('button', { name: 'Overwrite', exact: true }).tap();
        await overwrite.getByText(/No differences\./).waitFor();
        await overwrite.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await overwrite.waitFor({ state: 'hidden' });
        manyDifferences = true;
        await page.reload();
        await page.getByRole('button', { name: 'Options for Base', exact: true }).tap();
        await page.getByRole('button', { name: 'Overwrite', exact: true }).tap();
        await differences.waitFor();
        const checkScrolling = async (modal: Locator, label: string, prefix: string) => {
          const comparison = modal.getByRole('region', { name: label });
          for (const viewport of [
            { width: 320, height: 420 },
            { width: 900, height: 700 },
          ]) {
            await page.setViewportSize(viewport);
            await comparison.focus();
            await page.keyboard.press('End');
            await page.waitForFunction(() => {
              const region = document.querySelector('[role="alertdialog"] [role="region"]')!;
              return region.scrollTop > 0;
            });
            const layout = await comparison.evaluate((region) => {
              const dialog = region.closest('[role="alertdialog"]')!;
              const buttons = Array.from(dialog.querySelectorAll('button'));
              return {
                overflows: region.scrollHeight > region.clientHeight,
                horizontalOverflow: region.scrollWidth > region.clientWidth,
                actionsVisible: buttons.every((button) => {
                  const rect = button.getBoundingClientRect();
                  return rect.top >= region.getBoundingClientRect().bottom && rect.bottom <= innerHeight;
                }),
              };
            });
            assert.equal(layout.overflows, true);
            assert.equal(layout.horizontalOverflow, false);
            assert.equal(layout.actionsVisible, true);
            await page.screenshot({
              animations: 'disabled',
              path: fileURLToPath(new URL(`${name}-${prefix}-diff-${viewport.width}.png`, screenshots)),
            });
          }
        };
        await checkScrolling(overwrite, 'Overwrite tune comparison', 'overwrite');
        await overwrite.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await overwrite.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: /^Base/ }).tap();
        const longApply = page.getByRole('alertdialog', { name: 'Apply Base?', exact: true });
        await longApply.getByRole('list', { name: 'Tune differences' }).waitFor();
        await checkScrolling(longApply, 'Apply tune comparison', 'apply');
        assert.equal(applies, 4, 'scrolling the apply preview must not write');
        routeChanged = true;
        await longApply.getByRole('alert').filter({ hasText: 'The board connection changed' }).waitFor();
        assert.equal(await longApply.getByRole('button', { name: 'Apply tune', exact: true }).isDisabled(), true);
        await page.evaluate(() => window.dispatchEvent(new Event('floatview:back', { cancelable: true })));
        await longApply.waitFor({ state: 'hidden' });
        assert.equal(applies, 4, 'native Back after route replacement must not write');
        routeChanged = false;
        manyDifferences = false;
        await page.setViewportSize({ width: 390, height: 700 });
        await page.reload();
        await page.getByRole('button', { name: 'Options for Cruise', exact: true }).tap();
        await page.getByRole('button', { name: 'Rename', exact: true }).tap();
        const renameDialog = page.getByRole('alertdialog', { name: 'Rename tune', exact: true });
        await renameDialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Renamed Cruise');
        failMethod = 'refloat.tune.update';
        await renameDialog.getByRole('button', { name: 'Save', exact: true }).tap();
        await renameDialog.getByRole('alert').waitFor();
        assert.equal(await renameDialog.getByRole('alert').textContent(), 'Preset test failure');
        assert.equal(
          await renameDialog.getByRole('textbox', { name: 'Name', exact: true }).inputValue(),
          'Renamed Cruise'
        );
        failMethod = null;
        await renameDialog.getByRole('button', { name: 'Save', exact: true }).focus();
        await page.keyboard.press('Enter');
        await renameDialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Options for Renamed Cruise', exact: true }).tap();
        await page.getByRole('button', { name: 'Delete', exact: true }).tap();
        const deleteDialog = page.getByRole('alertdialog', { name: 'Delete Renamed Cruise?', exact: true });
        failMethod = 'refloat.tune.delete';
        await deleteDialog.getByRole('button', { name: 'Delete tune', exact: true }).tap();
        await deleteDialog.getByRole('alert').waitFor();
        assert.equal(await deleteDialog.getByRole('alert').textContent(), 'Preset test failure');
        await deleteDialog.getByRole('button', { name: 'Cancel', exact: true }).tap();
        await deleteDialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Options for Renamed Cruise', exact: true }).tap();
        await page.getByRole('button', { name: 'Delete', exact: true }).tap();
        assert.equal(await deleteDialog.getByRole('alert').count(), 0);
        failMethod = null;
        await deleteDialog.getByRole('button', { name: 'Delete tune', exact: true }).tap();
        await deleteDialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: /^Renamed Cruise/ }).waitFor({ state: 'hidden' });
        assert.equal(applies, 4, 'card menu actions must never apply a tune');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
        client.close();
        await stopMockServer();
      }
    }
  );
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: one tune list separates applying, compatibility, and card actions`, { timeout: 60000 }, async () => {
    const older = {
      tuneId: 'older-trail',
      revision: 1,
      name: 'Trail · 1.2',
      description: 'My favourite trail tune',
      identity: {
        packageName: 'refloat' as const,
        packageVersion: '1.2.3',
        schemaFingerprint: 'a'.repeat(64),
        wireSignature: 123,
      },
      values: { kp: { type: 'double' as const, value: 25 } },
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
    };
    const port = await startMockServer(11002, {
      safetyDisclaimerAccepted: true,
      initialRefloatTunes: [
        older,
        {
          ...older,
          tuneId: 'alternate',
          name: 'Alternate schema',
          identity: { ...older.identity, packageVersion: '1.3.0' },
        },
      ],
    });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', { deviceId: scan.discoveredDevices[0]!.deviceId, trackingMode: 'saved' });
      await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      if (name === 'chromium') await context.grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await context.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      const blocked: string[] = [];
      let applies = 0;
      await context.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        server.onMessage((raw) => socket.send(raw));
        socket.onMessage((raw) => {
          const { method, params } = JSON.parse(String(raw));
          if (method === 'refloat.tune.apply') applies++;
          if (method === 'diagnostics.report' && params.tuneUnavailable === 'not_listed') blocked.push(params.tuneId);
          server.send(raw);
        });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${endpoint.origin}/`);
      await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
      await page.getByRole('button', { name: 'Tunes…', exact: true }).tap();
      const oldCard = page.locator('[data-tune-id="older-trail"]');
      const oldButton = oldCard.locator(':scope > button');
      await oldButton.waitFor();
      assert.equal(await page.getByRole('button', { name: 'View all saved tunes' }).count(), 0);
      assert.equal(await oldCard.getAttribute('data-compatible'), 'false');
      await oldButton.getByText('Refloat 1.2.x', { exact: true }).waitFor();
      await oldButton.getByText('Unavailable', { exact: true }).waitFor();
      const screenshots = new URL('../generated/tune-library/', import.meta.url);
      await mkdir(screenshots, { recursive: true });
      const capture = async (state: string) => {
        await page.locator('[role="alertdialog"]').waitFor({ state: 'detached' });
        await page.screenshot({
          animations: 'disabled',
          path: fileURLToPath(new URL(`${name}-${state}.png`, screenshots)),
        });
      };
      await capture('unavailable-list-mobile');
      const alternate = page.locator('[data-tune-id="alternate"] > button');
      // The same version range can still be incompatible with this board's schema.
      await alternate.getByText('Refloat 1.3.x', { exact: true }).waitFor();
      await alternate.getByText('Unavailable', { exact: true }).waitFor();
      await alternate.tap();
      const info = page.getByRole('dialog', { name: 'Tune unavailable', exact: true });
      await info
        .getByText('This tune uses a different configuration and cannot be applied to this board.', { exact: true })
        .waitFor();
      await info.getByRole('button', { name: 'Done', exact: true }).tap();
      await info.waitFor({ state: 'hidden' });
      await oldButton.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
      await oldButton.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
      assert.equal(await info.count(), 0);
      await oldButton.focus();
      await page.keyboard.press('Enter');
      await info.getByText('Requires Refloat 1.2.x. This board uses 1.3.0.', { exact: true }).waitFor();
      await capture('incompatible-dialog-mobile');
      assert.deepEqual(blocked, ['alternate', 'older-trail']);
      assert.equal(applies, 0);
      await info.getByRole('button', { name: 'Done', exact: true }).tap();
      await info.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Options for Alternate schema', exact: true }).tap();
      await page.getByRole('button', { name: 'Delete', exact: true }).tap();
      const deleteAlternate = page.getByRole('alertdialog', { name: 'Delete Alternate schema?', exact: true });
      await deleteAlternate.getByRole('button', { name: 'Delete tune', exact: true }).tap();
      await deleteAlternate.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Save tune', exact: true }).tap();
      const save = page.getByRole('alertdialog', { name: 'Save current tune', exact: true });
      await save.getByRole('textbox', { name: 'Name', exact: true }).fill('Everyday · 1.3');
      await save.getByRole('button', { name: 'Save tune', exact: true }).tap();
      await save.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: /^Everyday · 1.3.*Active/ }).waitFor();
      const rows = page.locator('[data-tune-id]');
      assert.equal(await rows.first().getAttribute('data-compatible'), 'true');
      assert.equal(await rows.last().getAttribute('data-compatible'), 'false');
      await capture('cards-mobile');
      const options = page.getByRole('button', { name: 'Options for Trail · 1.2', exact: true });
      const cardBounds = await oldCard.boundingBox();
      const optionsBounds = await options.boundingBox();
      assert.ok(cardBounds && optionsBounds);
      assert.ok(optionsBounds.width >= 64, 'card menu needs a generous tap target');
      assert.ok(Math.abs(optionsBounds.height - cardBounds.height) <= 2, 'options must span the full card height');
      assert.ok(Math.abs(optionsBounds.x + optionsBounds.width - cardBounds.x - cardBounds.width) <= 2);
      await options.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
      await options.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
      assert.equal(await options.getAttribute('aria-expanded'), 'false');
      await options.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Rename', exact: true }).waitFor();
      const unavailableOverwrite = page.getByRole('button', { name: 'Overwrite', exact: true });
      const renameAction = page.getByRole('button', { name: 'Rename', exact: true });
      const deleteAction = page.getByRole('button', { name: 'Delete', exact: true });
      assert.equal(await unavailableOverwrite.isDisabled(), true);
      assert.equal(await renameAction.isEnabled(), true);
      assert.equal(await deleteAction.isEnabled(), true);
      assert.equal(await unavailableOverwrite.evaluate((element) => getComputedStyle(element).opacity), '0.5');
      assert.equal(await renameAction.evaluate((element) => getComputedStyle(element).opacity), '1');
      await unavailableOverwrite.dispatchEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1 });
      await unavailableOverwrite.dispatchEvent('pointerup', { button: 0, isPrimary: true, pointerId: 1 });
      await unavailableOverwrite.dispatchEvent('click', { detail: 0 });
      assert.equal(await page.getByRole('alertdialog').count(), 0);
      assert.equal(await options.getAttribute('aria-expanded'), 'true');
      await capture('card-menu-mobile');
      assert.equal(applies, 0);
      await page.keyboard.press('Escape');
      assert.equal(await options.getAttribute('aria-expanded'), 'false');
      assert.equal(await options.evaluate((element) => element === document.activeElement), true);
      await options.tap({ position: { x: 4, y: optionsBounds.height / 2 } });
      assert.equal(await options.getAttribute('aria-expanded'), 'true');
      assert.equal(applies, 0, 'a tap near the divider must open the menu without applying the tune');
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1280, height: 900 });
      await capture('cards-desktop');
      await options.click();
      await page.getByRole('button', { name: 'Rename', exact: true }).click();
      const rename = page.getByRole('alertdialog', { name: 'Rename tune', exact: true });
      await rename.getByRole('textbox', { name: 'Name', exact: true }).fill('Trail archive');
      await rename.getByRole('button', { name: 'Save', exact: true }).click();
      await rename.waitFor({ state: 'hidden' });
      const saved = await client.request('refloat.tune.get', { tuneId: older.tuneId });
      assert.equal(saved.name, 'Trail archive');
      assert.deepEqual(saved.identity, older.identity);
      assert.deepEqual(saved.values, older.values);
      assert.equal(applies, 0);
      await page.getByRole('button', { name: /^Everyday · 1.3.*Active/ }).waitFor();
      // The matching page must be loaded before newer incompatible library pages.
      const config = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
      const library = await client.request('refloat.tune.list', { identity: null, limit: 50 });
      const everyday = await client.request('refloat.tune.get', {
        tuneId: library.items.find((tune) => tune.name === 'Everyday · 1.3')!.tuneId,
      });
      for (let index = 0; index < 51; index++)
        await client.request('refloat.tune.create', {
          name: `Pagination ${index}`,
          description: null,
          identity: config.identity,
          sourceRevision: config.revision,
          values: everyday.values,
        });
      // A metadata update makes the incompatible tune newest in the unfiltered library.
      await client.request('refloat.tune.update', {
        tuneId: saved.tuneId,
        expectedRevision: saved.revision,
        name: saved.name,
        description: saved.description,
        values: saved.values,
      });
      await page.reload();
      await page.locator('[data-tune-id][data-compatible="true"]').first().waitFor();
      assert.equal(await rows.first().getAttribute('data-compatible'), 'true');
      await rows.last().scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelectorAll('[data-tune-id]').length === 53);
      const ids = await rows.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-tune-id')));
      assert.equal(new Set(ids).size, 53);
      assert.equal(await rows.last().getAttribute('data-tune-id'), older.tuneId);
      await rows.last().scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: 'Options for Trail archive', exact: true }).click();
      const renameBounds = await page.getByRole('button', { name: 'Rename', exact: true }).boundingBox();
      const deleteBounds = await page.getByRole('button', { name: 'Delete', exact: true }).boundingBox();
      assert.ok(renameBounds && deleteBounds);
      assert.ok(
        renameBounds.y >= 0 && deleteBounds.y + deleteBounds.height <= 900,
        'last-card menu must fit on screen'
      );
      assert.equal(applies, 0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: compatible patch schemas enable Tune review, apply and overwrite`, { timeout: 30000 }, async () => {
    const identity = {
      packageName: 'refloat' as const,
      packageVersion: '1.3.1',
      schemaFingerprint: '6bc6bfa433f8205519bc931723e39252aa71c9f538a0ed7c200d688486c63e73',
      wireSignature: 421_162_011,
    };
    const port = await startMockServer(11002, {
      safetyDisclaimerAccepted: true,
      initialRefloatTunes: [
        {
          tuneId: 'patch-tune',
          revision: 1,
          name: 'Patch tune',
          description: null,
          identity,
          values: {
            'leds.on': { type: 'boolean', value: false },
            'leds.headlights_on': { type: 'boolean', value: true },
          },
          createdAt: '2026-11-10T00:00:00.000Z',
          updatedAt: '2026-11-10T00:00:00.000Z',
        },
      ],
    });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', { deviceId: scan.discoveredDevices[0]!.deviceId, trackingMode: 'guest' });
      await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      if (name === 'chromium') await context.grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await context.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(`${endpoint.origin}/`);
      await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
      await page.getByRole('button', { name: 'Tunes…', exact: true }).tap();
      const card = page.locator('[data-tune-id="patch-tune"]');
      await card.waitFor();
      assert.equal(await card.getAttribute('data-compatible'), 'true');
      await card.getByText('Refloat 1.3.x', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Options for Patch tune', exact: true }).tap();
      const overwrite = page.getByRole('button', { name: 'Overwrite', exact: true });
      assert.equal(await overwrite.isEnabled(), true);
      assert.equal(await overwrite.evaluate((element) => getComputedStyle(element).opacity), '1');
      await overwrite.tap();
      const overwriteDialog = page.getByRole('alertdialog', { name: 'Overwrite Patch tune?', exact: true });
      await overwriteDialog.getByText('1 setting will change', { exact: true }).waitFor();
      await overwriteDialog.getByRole('button', { name: 'Overwrite', exact: true }).tap();
      await overwriteDialog.waitFor({ state: 'hidden' });
      const saved = await client.request('refloat.tune.get', { tuneId: 'patch-tune' });
      assert.deepEqual(saved.identity, identity);
      await card.getByText('Refloat 1.3.x', { exact: true }).waitFor();
      await page.screenshot({
        animations: 'disabled',
        path: fileURLToPath(new URL(`../generated/tune-library/${name}-patch-family.png`, import.meta.url)),
      });
      assert.deepEqual(saved.values['leds.on'], { type: 'boolean', value: true });
      await client.request('refloat.tune.update', {
        tuneId: saved.tuneId,
        expectedRevision: saved.revision,
        name: saved.name,
        description: saved.description,
        values: { ...saved.values, 'leds.on': { type: 'boolean', value: false } },
      });
      await page.reload();
      await page.getByRole('button', { name: /^Patch tune/ }).tap();
      const apply = page.getByRole('alertdialog', { name: 'Apply Patch tune?', exact: true });
      await apply.getByText('1 setting will change', { exact: true }).waitFor();
      await apply.getByRole('button', { name: 'Apply tune', exact: true }).tap();
      await apply.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: /^Patch tune.*Active/ }).waitFor();
      const current = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
      assert.equal(current.identity.packageVersion, '1.3.0');
      assert.deepEqual(current.values['leds.on'], { type: 'boolean', value: false });
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(
    `${name}: Tune confirmation waits for the read and resolves uncertain writes without retrying`,
    { timeout: 45000 },
    async () => {
      const port = await startMockServer(11002, { safetyDisclaimerAccepted: true });
      const endpoint = getMockBootstrap(port);
      const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
      const browser = await engine.launch();
      try {
        await client.request('bluetooth.requestPermission', {});
        await client.request('bluetooth.scan', { timeoutMs: 100 });
        const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
        await client.request('device.connect', {
          deviceId: scan.discoveredDevices[0]!.deviceId,
          trackingMode: 'saved',
        });
        await client.waitForState((s) => s.activeConnection?.state === 'ready');
        const current = await client.request('refloat.configuration.read', { source: 'current', refresh: true });
        for (const name of ['Base', 'Target']) {
          await client.request('refloat.tune.create', {
            name,
            description: null,
            identity: current.identity,
            sourceRevision: current.revision,
            values: {
              'leds.on': { type: 'boolean', value: name === 'Base' },
              'leds.headlights_on': current.values['leds.headlights_on']!,
            },
          });
        }
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          reducedMotion: 'reduce',
        });
        if (name === 'chromium') await context.grantPermissions(['local-network-access'], { origin: endpoint.origin });
        await context.route(endpoint.origin + '/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
        let reconnecting = false;
        let differentValues = false;
        let delayNextRead = false;
        let holdRead = false,
          lostCurrent = false,
          failRead = false,
          replaceSchema = false;
        let outcome: 'before' | 'after' | 'success' = 'before';
        let applies = 0;
        let reads = 0;
        let recovery: 'fail' | 'previous' | 'different' | 'disconnect' | 'target' | 'busy' = 'fail';
        let busy = false;
        let holdWrite = false;
        let delayWrite = false;
        const events: string[] = [];
        let pendingReply = 0;
        await context.routeWebSocket('**/api/ws?*', (socket) => {
          const server = socket.connectToServer();
          let lastState: string;
          let pendingApply: number | undefined;
          function publish() {
            const message = JSON.parse(lastState);
            const config = message.data.activeConnection.refloatConfiguration;
            if (reconnecting) message.data.activeConnection.state = 'reconnecting';
            if (holdRead) config.pendingOperation = 'readCurrent';
            if (holdWrite) config.pendingOperation = 'write';
            if (busy) config.pendingOperation = 'readDefault';
            if (lostCurrent) {
              config.currentLoaded = false;
              config.writable = false;
            }
            if (replaceSchema) config.schemaFingerprint = 'e'.repeat(64);
            socket.send(JSON.stringify(message));
          }
          function unavailable(id: number) {
            lostCurrent = !holdWrite;
            publish();
            socket.send(
              JSON.stringify({ id, error: { code: 'unavailable', message: 'Backend service is unavailable' } })
            );
          }
          server.onMessage((raw) => {
            const message = JSON.parse(String(raw));
            if (message.event === 'state.changed') {
              lastState = String(raw);
              publish();
              return;
            }
            if (pendingApply !== undefined && message.id === pendingApply) {
              pendingApply = undefined;
              assert.ok(message.result);
              unavailable(message.id);
              return;
            }
            if (message.result?.observation && differentValues) {
              message.result.observation.matchingIds = [];
              socket.send(JSON.stringify(message));
              return;
            }
            if (message.result?.source === 'current' && differentValues) {
              const headlights = message.result.values['leds.headlights_on'];
              headlights.value = !headlights.value;
              socket.send(JSON.stringify(message));
              return;
            }
            if (message.result?.source === 'current' && holdRead) {
              publish();
              pendingReply++;
            }
            socket.send(raw);
          });
          socket.onMessage((raw) => {
            const request = JSON.parse(String(raw));
            if (request.method === 'diagnostics.report' && request.params.tuneEvent)
              events.push(request.params.tuneEvent);
            if (request.method === 'refloat.configuration.read' && request.params.refresh !== false) {
              reads++;
              assert.equal(request.params.refresh, true);
              holdRead = delayNextRead;
              delayNextRead = false;
              if (failRead) {
                unavailable(request.id);
                return;
              }
              lostCurrent = false;
            }
            if (request.method === 'refloat.tune.apply') {
              applies++;
              holdWrite = delayWrite;
              failRead = recovery === 'fail';
              differentValues = recovery === 'different';
              reconnecting = recovery === 'disconnect';
              busy = recovery === 'busy';
              if (outcome === 'before') {
                unavailable(request.id);
                return;
              }
              if (outcome === 'after') pendingApply = request.id;
            }
            server.send(raw);
          });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
        await page.goto(endpoint.origin + '/');
        await button('Board actions').tap();
        await button('Tunes…').getByText('Base', { exact: true }).waitFor();
        await button('Tunes…').tap();
        await button(/^Base/).tap();
        const dialog = page.getByRole('alertdialog');
        await dialog.getByRole('button', { name: 'Done' }).tap();
        await button(/^Base.*Active/).waitFor();
        await button(/^Target/).tap();
        const apply = button('Apply tune');
        const check = button('Check board');
        await apply.waitFor();

        // Keep sending readCurrent after returning the refreshed values.
        delayNextRead = true;
        await apply.tap();
        await dialog.getByText(/still busy/).waitFor();
        assert.equal(pendingReply, 1);
        assert.equal(applies, 0);
        holdRead = false;
        await button('Retry read').tap();
        await apply.waitFor();
        delayNextRead = true;
        await apply.tap();
        await dialog.getByText('Applying…').waitFor();
        await page.waitForTimeout(150);
        assert.equal(pendingReply, 2);
        assert.equal(applies, 0);
        const beforeRecovery = reads;
        holdRead = false;
        await dialog.getByText(/Could not check/).waitFor();
        assert.equal(reads, beforeRecovery + 1);
        assert.equal(applies, 1);
        assert.equal(await button(/^Base.*Active/).count(), 0);
        await check.dispatchEvent('pointerdown', { isPrimary: false, pointerId: 2, button: 0 });
        await check.dispatchEvent('pointerup', { isPrimary: false, pointerId: 2, button: 0 });
        assert.equal(await check.isVisible(), true);
        assert.equal(reads, beforeRecovery + 1, 'non-primary input ignored');
        failRead = false;
        await check.focus();
        await page.keyboard.press('Enter');
        await apply.waitFor();
        await button(/^Base.*Active/).waitFor();
        assert.equal(applies, 1);

        recovery = 'previous';
        await apply.tap();
        await dialog.getByText(/still has the previous settings/).waitFor();
        await button(/^Base.*Active/).waitFor();
        assert.equal(applies, 2);

        // A third configuration matches neither candidate. Refresh the comparison only.
        recovery = 'different';
        await apply.tap();
        await dialog.getByText('2 settings will change').waitFor();
        assert.equal(await button(/^(Base|Target).*Active/).count(), 0);
        differentValues = false;
        await apply.tap();
        await dialog.getByText('1 setting will change').waitFor();
        assert.equal(applies, 3);

        // The mock writes the Tune but the UI receives no confirmation.
        outcome = 'after';
        recovery = 'fail';
        await apply.tap();
        await dialog.getByText(/Could not check/).waitFor();
        failRead = false;
        await dialog.getByRole('button', { name: 'Cancel' }).tap();
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(await button(/^(Base|Target).*Active/).count(), 0);
        await check.tap();
        await button(/^Target.*Active/).waitFor();
        assert.equal(applies, 4);
        for (const code of [
          'settle_timeout',
          'apply_submitted',
          'apply_unconfirmed',
          'check_failed',
          'check_previous',
          'check_other',
          'check_target',
        ])
          assert.ok(events.includes(code), code);
        // Real BLE can fail the apply before the write-cleared snapshot arrives.
        recovery = 'target';
        await button(/^Base/).tap();
        await apply.waitFor();
        const beforeLateSnapshot = reads;
        delayWrite = true;
        await apply.tap();
        await dialog.getByText('Checking…', { exact: true }).waitFor();
        assert.equal(reads, beforeLateSnapshot + 1, 'no recovery while the write is pending');
        holdWrite = false;
        delayWrite = false;
        lostCurrent = true;
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(reads, beforeLateSnapshot + 2, 'one recovery read after the write clears');
        await button(/^Base.*Active/).waitFor();
        await page.getByText('Base is active.').waitFor();
        assert.equal(applies, 5, 'checking in the modal must never issue another write');

        // An unrelated operation prevents automatic recovery, even after it clears.
        outcome = 'before';
        recovery = 'busy';
        await button(/^Target/).tap();
        await apply.waitFor();
        const beforeBusy = reads;
        await apply.tap();
        await dialog.getByText(/Could not confirm whether/).waitFor();
        assert.ok(await check.isDisabled());
        assert.equal(await dialog.getByText(/setting will change/).count(), 0);
        busy = false;
        await page.waitForFunction(
          () => !document.querySelector<HTMLButtonElement>('[role="alertdialog"] button:disabled')
        );
        assert.equal(reads, beforeBusy + 1);
        await check.tap();
        await dialog.getByText(/still has the previous settings/).waitFor();
        await dialog.getByRole('button', { name: 'Cancel' }).tap();
        assert.equal(applies, 6);

        // A write that never settles leaves only manual recovery, even if it clears later.
        recovery = 'previous';
        delayWrite = true;
        await button(/^Target/).tap();
        await apply.waitFor();
        const beforeStall = reads;
        await apply.tap();
        await dialog.getByText(/Could not confirm whether/).waitFor();
        assert.ok(await check.isDisabled());
        holdWrite = false;
        delayWrite = false;
        lostCurrent = true;
        await page.waitForFunction(
          () => !document.querySelector<HTMLButtonElement>('[role="alertdialog"] button:disabled')
        );
        assert.equal(reads, beforeStall + 1);
        await check.tap();
        await dialog.getByText(/still has the previous settings/).waitFor();
        await dialog.getByRole('button', { name: 'Cancel' }).tap();
        assert.equal(applies, 7);

        // Disconnect after submission. A return to the same board allows only a fresh read.
        for (const dismiss of [false, true]) {
          recovery = 'disconnect';
          await button(/^Target/).tap();
          await apply.waitFor();
          const beforeDisconnect = reads;
          await apply.tap();
          await dialog.getByText(/Reconnect to the same board/).waitFor();
          assert.equal(reads, beforeDisconnect + 1, 'only the pre-write read was sent');
          const submissions: number = applies;
          assert.equal(await check.count(), 0);
          assert.equal(await apply.count(), 0);
          if (dismiss) {
            await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
            await dialog.waitFor({ state: 'hidden' });
            await page.getByText(/Reconnect to the same board/).waitFor();
            assert.equal(await button('Retry').count(), 0);
          }
          reconnecting = false;
          await check.tap();
          await dialog.waitFor({ state: 'hidden' });
          await button(/^Base.*Active/).waitFor();
          assert.equal(applies, submissions, 'a reconnect check cannot submit the old preview');
        }

        // A replacement schema also invalidates a list-only Active badge.
        replaceSchema = true;
        await button('Retry').waitFor();
        assert.equal(await button(/^Base.*Active/).count(), 0);
        assert.equal(await page.getByText('Base is active.').count(), 0);
        replaceSchema = false;
        await button('Retry').tap();
        outcome = 'success';
        await button(/^Target/).tap();
        await apply.waitFor();
        delayNextRead = true;
        await apply.tap();
        await dialog.getByText('Applying…').waitFor();
        replaceSchema = true;
        await dialog.getByText(/board connection changed/).waitFor();
        replaceSchema = false;
        holdRead = false;
        assert.equal(await apply.isDisabled(), true);
        assert.equal(applies, 9);
      } finally {
        client.close();
        await browser.close();
        await stopMockServer();
      }
    }
  );
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: Current Tune opens the library from normal and custom views`, { timeout: 30000 }, async () => {
    const initialRefloatTunes = ['Street', 'Trail', 'Cruise', 'Street copy'].map((name, index) => ({
      tuneId: 'preset-' + index,
      revision: 1,
      name,
      description: ['My everyday setup', 'Quick turns on dirt', 'Relaxed rides along the coast', null][index] ?? null,
      identity: {
        packageName: 'refloat' as const,
        packageVersion: '1.3.0',
        schemaFingerprint: '62681208dc609eb19420c89df65105f018499aa9f5741f295f00d62ea5a1bceb',
        wireSignature: 421_162_011,
      },
      values: {
        'leds.on': { type: 'boolean' as const, value: index !== 1 },
        'leds.headlights_on': { type: 'boolean' as const, value: index !== 2 },
      },
      createdAt: '2026-11-10T00:00:00.000Z',
      updatedAt: `2026-11-1${index}T00:00:00.000Z`,
    }));
    const port = await startMockServer(11002, {
      safetyDisclaimerAccepted: true,
      deferRefloatSchema: true,
      initialRefloatTunes,
    });
    const endpoint = getMockBootstrap(port);
    const client = await ConformanceClient.open(endpoint.webSocketUrl, endpoint.origin);
    const browser = await engine.launch();
    try {
      await client.request('bluetooth.requestPermission', {});
      await client.request('bluetooth.scan', { timeoutMs: 100 });
      const scan = await client.waitForState((s) => s.discoveredDevices.length > 0);
      await client.request('device.connect', { deviceId: scan.discoveredDevices[0]!.deviceId, trackingMode: 'saved' });
      const ready = await client.waitForState((s) => s.activeConnection?.state === 'ready');
      const savedDeviceId = ready.activeConnection!.savedDeviceId!;
      const profile = await client.request('boardProfile.get', { savedDeviceId });
      await client.request('boardProfile.update', {
        savedDeviceId,
        expectedRevision: profile.revision,
        patch: {
          lastLiveView: 'normal',
          customDashboard: {
            version: 1,
            widgets: [
              { id: 'speed', kind: 'visual', visual: 'speedGauge', size: { columns: 4, rows: 3 } },
              { id: 'tune', kind: 'action', action: 'currentTune', size: { columns: 2, rows: 1 } },
              {
                id: 'distance',
                kind: 'reading',
                field: 'distanceM',
                presentation: 'number',
                size: { columns: 2, rows: 1 },
              },
              { id: 'battery', kind: 'visual', visual: 'battery', size: { columns: 2, rows: 2 } },
              { id: 'temps', kind: 'visual', visual: 'temperatures', size: { columns: 2, rows: 2 } },
              { id: 'footpads', kind: 'visual', visual: 'footpads', size: { columns: 4, rows: 1 } },
            ],
          },
        },
      });
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      if (name === 'chromium') await context.grantPermissions(['local-network-access'], { origin: endpoint.origin });
      await context.route(`${endpoint.origin}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
      const requests: string[] = [];
      let failRefresh = false;
      await context.routeWebSocket('**/api/ws?*', (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((raw) => {
          const { method, id } = JSON.parse(String(raw));
          if (
            method.startsWith('refloat.configuration.') ||
            method === 'refloat.tune.get' ||
            method === 'refloat.tune.refresh'
          )
            requests.push(method);
          if (method === 'refloat.tune.refresh' && failRefresh) {
            socket.send(JSON.stringify({ id, error: { code: 'unavailable', message: 'Refresh failed' } }));
            return;
          }
          server.send(raw);
        });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(`${endpoint.origin}/`);
      const normal = page.getByRole('region', { name: 'Live board widgets' });
      const row = normal.locator('.live-value-button').first();
      const centre = normal.locator('.gauge-centre .live-value-button');
      const picker = page.getByRole('dialog', { name: 'Choose a value' });
      for (const box of [row, centre]) {
        await box.press('Shift+Enter');
        const choice = picker.getByRole('button', { name: 'Current Tune', exact: true });
        await choice.getByText('2 matches').waitFor();
        await choice.tap();
        await picker.waitFor({ state: 'hidden' });
        await box.getByText('2 matches').waitFor();
      }
      await page.reload();
      await row.getByText('2 matches').waitFor();
      await centre.getByText('2 matches').waitFor();
      await row.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
      await row.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
      assert.equal(await page.getByRole('heading', { name: 'Tunes' }).count(), 0);
      const bounds = (await row.boundingBox())!;
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await picker.waitFor();
      await page.mouse.up();
      await picker.getByRole('button', { name: 'Cancel' }).tap();
      await row.tap();
      const done = page.getByRole('button', { name: 'Done', exact: true });
      await done.tap();
      await row.getByText('2 matches').waitFor();
      await centre.press('Enter');
      await done.tap();
      await centre.getByText('2 matches').waitFor();
      assert.equal(requests.length, 0);
      await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
      await page.getByRole('button', { name: 'Custom View', exact: true }).tap();
      const widget = page
        .getByRole('region', { name: 'Custom dashboard' })
        .getByRole('button', { name: /^Current Tune/i });
      await widget.getByText('2 matches').waitFor();
      await widget.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
      await widget.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
      assert.equal(await page.getByRole('heading', { name: 'Tunes' }).count(), 0);
      await widget.tap();
      const cards = page.locator('[data-tune-id]');
      await cards.nth(1).getByText('Active').waitFor();
      await cards.first().getByText('Active').waitFor();
      await cards.nth(3).getByText('Trail').waitFor();
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      await widget.getByText('2 matches').waitFor();
      await widget.press('Enter');
      await cards.first().getByText('Active').waitFor();
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      await page.getByRole('button', { name: 'Board actions', exact: true }).tap();
      const tunes = page.getByRole('button', { name: 'Tunes…', exact: true });
      await tunes.getByText('2 matches').waitFor();
      await client.request('refloat.tune.delete', { tuneId: 'preset-3', expectedRevision: 1 });
      await tunes.tap();
      await cards.first().getByText('Active').waitFor();
      const dir = new URL('../generated/tune-library/', import.meta.url);
      await mkdir(dir, { recursive: true });
      const capture = async (view: string) =>
        page.screenshot({ animations: 'disabled', path: fileURLToPath(new URL(`${name}-current-${view}.png`, dir)) });
      await capture('library');
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      await tunes.getByText('Street').waitFor();
      await tunes.scrollIntoViewIfNeeded();
      await capture('actions');
      await page.keyboard.press('Escape');
      await widget.getByText('Street').waitFor();
      await capture('widget');
      assert.equal(requests.length, 0);
      assert.equal(
        (await client.request('state.get', {})).activeConnection!.refloatConfiguration?.availability,
        'deferred'
      );
      await widget.tap();
      const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
      await refresh.dispatchEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 2 });
      await refresh.dispatchEvent('pointerup', { button: 0, isPrimary: false, pointerId: 2 });
      assert.equal(requests.length, 0);
      failRefresh = true;
      await refresh.tap();
      await page.getByRole('dialog', { name: 'Tunes' }).getByText('Refresh failed').waitFor();
      assert.equal(await cards.getByText('Active').count(), 0);
      failRefresh = false;
      await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter');
      await cards.first().getByText('Active').waitFor();
      await refresh.press('Enter');
      await refresh.waitFor();
      await cards.first().getByText('Active').waitFor();
      assert.deepEqual(requests, Array(3).fill('refloat.tune.refresh'));
      assert.equal(
        (await client.request('state.get', {})).activeConnection!.refloatConfiguration?.availability,
        'deferred'
      );
    } finally {
      await browser.close();
      client.close();
      await stopMockServer();
    }
  });
}

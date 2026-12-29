import assert from 'node:assert/strict';
import { validatePermissions } from '../../frontend/src/lib/backend/permissions.ts';
import { ConformanceClient } from '../src/client.ts';
import type { PhysicalTarget } from '../src/suite.ts';

// Real listener and disposable storage. No BLE scans or fixture required.
export async function checkBrowserRestart(target: PhysicalTarget) {
  await target.prepareSuite!(() => {});
  let client: ConformanceClient | undefined;
  try {
    const first = await target.start();
    const bootstrap = await (await fetch(first.origin + '/api/bootstrap')).json();
    assert.equal(bootstrap.platform, 'web');
    client = await ConformanceClient.open(first.url, first.origin);
    const initial = await client.request('state.get', {});
    validatePermissions(initial.permissions);
    await client.request('settings.update', {
      expectedRevision: initial.settings.revision,
      patch: { themePreference: 'dark' },
    });
    client.close();
    const reload = await target.endpoint();
    assert.ok(reload.url === first.url);
    assert.match(await (await fetch(reload.origin)).text(), /data-startup-theme="dark"/);
    client = await ConformanceClient.open(reload.url, reload.origin);
    assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
    client.close();
    await target.stop();
    const restarted = await target.start();
    assert.ok(new URL(restarted.url).search !== new URL(first.url).search);
    client = await ConformanceClient.open(restarted.url, restarted.origin);
    assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
  } finally {
    client?.close();
    await target.finishSuite!(() => {});
  }
}

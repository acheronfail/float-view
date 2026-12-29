import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePermissions } from '../../frontend/src/lib/backend/permissions.ts';
import { ConformanceClient } from '../src/client.ts';
import { linuxPhysicalTarget as linux, linuxDesktopTarget as desktop, quitDesktop } from '../targets/linux.ts';

// Real listener and disposable storage. No BLE scans or fixture required.
test('Linux browser reload and process restart preserve the shared settings', async () => {
  await linux.prepareSuite!(() => {});
  let client: ConformanceClient | undefined;
  try {
    const first = await linux.start();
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
    const reload = await linux.endpoint();
    assert.ok(reload.url === first.url);
    assert.match(await (await fetch(reload.origin)).text(), /data-startup-theme="dark"/);
    client = await ConformanceClient.open(reload.url, reload.origin);
    assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
    client.close();
    await linux.stop();
    const restarted = await linux.start();
    assert.ok(new URL(restarted.url).search !== new URL(first.url).search);
    client = await ConformanceClient.open(restarted.url, restarted.origin);
    assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
  } finally {
    client?.close();
    await linux.finishSuite!(() => {});
  }
});

test('Linux Speech Dispatcher preview', { skip: process.env.FLOAT_VIEW_TEST_SPEECH !== '1' }, async () => {
  await linux.prepareSuite!(() => {});
  let client: ConformanceClient | undefined;
  try {
    const endpoint = await linux.start();
    client = await ConformanceClient.open(endpoint.url, endpoint.origin);
    let state = await client.request('state.get', {});
    for (let attempt = 0; attempt < 50 && state.announcementAudio.status !== 'ready'; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      state = await client.request('state.get', {});
    }
    assert.equal(state.announcementAudio.status, 'ready', state.announcementAudio.reason ?? undefined);
    let settings = state.settings;
    for (const volumePercent of [0, 25]) {
      settings = await client.request('settings.update', {
        expectedRevision: settings.revision,
        patch: { announcements: { ...settings.announcements, speechEnabled: true, volumePercent } },
      });
      assert.deepEqual(await client.request('announcements.test', { kind: 'combined' }, 12_000), {
        outcome: 'finished',
      });
    }
  } finally {
    client?.close();
    await linux.finishSuite!(() => {});
  }
});

test(
  'Linux desktop close, reactivate and quit without a tray',
  { skip: process.env.FLOAT_VIEW_TEST_DESKTOP !== '1' },
  async () => {
    await desktop.prepareSuite!(() => {});
    let client: ConformanceClient | undefined;
    try {
      let endpoint = await desktop.start();
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      const initial = await client.request('state.get', {});
      await client.request('settings.update', {
        expectedRevision: initial.settings.revision,
        patch: { themePreference: 'dark' },
      });
      for (let i = 0; i < 2; i++) {
        await desktop.background!();
        client.close();
        await desktop.foreground!();
        const next = await desktop.endpoint();
        assert.ok(new URL(next.url).search !== new URL(endpoint.url).search);
        endpoint = next;
        client = await ConformanceClient.open(endpoint.url, endpoint.origin);
        assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
      }
      await desktop.background!();
      client.close();
      await quitDesktop();
      const restarted = await desktop.start();
      client = await ConformanceClient.open(restarted.url, restarted.origin);
      assert.equal((await client.request('state.get', {})).settings.themePreference, 'dark');
      client.close();
      await quitDesktop();
    } finally {
      client?.close();
      await desktop.finishSuite!(() => {});
    }
  }
);

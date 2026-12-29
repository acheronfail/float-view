import { rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium, type Browser } from 'playwright';
import { ConformanceClient } from '../src/client.ts';
import { assignedPort, browserReadiness, forwardedBootstrap } from '../src/native-endpoint.ts';
import { buildWindows, windowsDesktopTarget, windowsExportContents, windowsLaunch } from '../targets/windows.ts';

test('WebView2 renders and reloads the shared UI and confines navigation to the app', async () => {
  buildWindows();
  const root = mkdtempSync(join(tmpdir(), 'float-view-webview-'));
  const { executable, env } = windowsLaunch(root);
  // Only this test's isolated WebView uses the debugging endpoint.
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=0 --remote-debugging-address=127.0.0.1';
  const host = spawn(executable, ['--desktop-test'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  let browser: Browser | undefined;
  let client: ConformanceClient | undefined;
  try {
    const port = await browserReadiness(host, 35000);
    const { origin, url } = await forwardedBootstrap(port, port);
    assert.equal((await (await fetch(origin + '/api/bootstrap')).json()).platform, 'windows');
    const debug = readFileSync(join(root, 'FloatView/WebView2/EBWebView/DevToolsActivePort'), 'utf8');
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + assignedPort(debug.split('\n')[0]!));
    const page = browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((page) => page.url() === origin + '/');
    assert.ok(page);
    const dialog = page.getByRole('alertdialog', { name: 'Ride safely' });
    await dialog.waitFor();
    client = await ConformanceClient.open(url, origin);
    const initial = await client.request('state.get', {});
    await client.request('settings.update', {
      expectedRevision: initial.settings.revision,
      patch: { themePreference: 'dark' },
    });
    await page.reload();
    await dialog.waitFor();
    assert.equal(await page.locator('[data-startup-theme]').first().getAttribute('data-startup-theme'), 'dark');
    assert.equal(await page.evaluate(() => Notification.requestPermission()), 'denied');
    assert.equal((await client.request('app.export', {})).delivery, 'presented');
    assert.match(await windowsExportContents(root), /manifest\.json/);
    await page.evaluate(() => {
      window.location.assign('/outside');
    });
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => location.pathname), '/');
    assert.ok(await dialog.getByRole('button', { name: 'I agree' }).isEnabled());
  } finally {
    client?.close();
    await browser?.close();
    const exit = once(host, 'exit');
    const kill = setTimeout(() => host.kill(), 10000);
    try {
      if (host.exitCode === null && host.signalCode === null) host.stdin.end();
      if (host.exitCode === null && host.signalCode === null) await exit;
    } finally {
      clearTimeout(kill);
      await rm(root, { recursive: true, force: true, maxRetries: 10 });
    }
  }
  assert.equal(host.exitCode, 0);
});

test('Windows desktop close and relaunch replace only the listener and view', async () => {
  const target = windowsDesktopTarget;
  await target.prepareSuite!(() => {});
  let client: ConformanceClient | undefined;
  try {
    let endpoint = await target.start();
    for (let attempt = 0; attempt < 3; attempt++) {
      client = await ConformanceClient.open(endpoint.url, endpoint.origin);
      const { settings } = await client.request('state.get', {});
      if (attempt === 0)
        await client.request('settings.update', {
          expectedRevision: settings.revision,
          patch: { themePreference: 'dark' },
        });
      else assert.equal(settings.themePreference, 'dark');
      client.close();
      await target.background!();
      await target.foreground!();
      const next = await target.endpoint();
      assert.ok(new URL(next.url).search !== new URL(endpoint.url).search);
      endpoint = next;
    }
  } finally {
    client?.close();
    await target.finishSuite!(() => {});
  }
});

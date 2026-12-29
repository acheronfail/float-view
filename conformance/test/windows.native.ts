import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildWindows, windowsLaunch, windowsPhysicalTarget } from '../targets/windows.ts';
import { checkBrowserRestart } from './browser-host.ts';

test('Windows browser reload and process restart preserve the shared settings', async () => {
  await checkBrowserRestart(windowsPhysicalTarget);
});

test('Windows rejects a junction in place of the storage root before writing to it', () => {
  buildWindows();
  const root = mkdtempSync(join(tmpdir(), 'float-view-junction-'));
  try {
    const outside = join(root, 'outside');
    mkdirSync(outside);
    mkdirSync(join(root, 'FloatView'));
    symlinkSync(outside, join(root, 'FloatView', 'Sessions'), 'junction');
    const { executable, env } = windowsLaunch(root);
    const run = spawnSync(executable, ['--exit-on-stdin-close'], { env, encoding: 'utf8', timeout: 10000 });
    assert.ifError(run.error);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /Cannot open Float View data/);
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test(
  'Edge renders and reloads the embedded Windows frontend',
  { skip: process.env.FLOAT_VIEW_TEST_EDGE !== '1' },
  async () => {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ channel: 'msedge' });
    try {
      await windowsPhysicalTarget.prepareSuite!(() => {});
      const { origin } = await windowsPhysicalTarget.start();
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const dialog = page.getByRole('alertdialog', { name: 'Ride safely' });
      await page.goto(origin);
      await dialog.waitFor();
      await page.reload();
      await dialog.waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'I agree' }).isEnabled(), true);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await windowsPhysicalTarget.finishSuite!(() => {});
    }
  }
);

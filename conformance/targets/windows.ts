import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { browserReadiness, forwardedBootstrap, waitForWindowClose } from '../src/native-endpoint.ts';
import type { PhysicalTarget } from '../src/suite.ts';

const core = fileURLToPath(new URL('../../backends/core/', import.meta.url));
let root: string | undefined;
let child: ChildProcess | undefined;
let port = 0;

export function buildWindows() {
  if (process.platform !== 'win32') throw new Error('Windows host requires Windows');
  if (process.env.FLOAT_VIEW_WINDOWS_EXE) return;
  const frontend = join(core, '../../frontend');
  if (!existsSync(join(frontend, 'build/index.html'))) {
    execFileSync('cmd.exe', ['/d', '/c', 'npm run build'], { cwd: frontend, stdio: 'inherit' });
  }
  execFileSync('cargo', ['build', '--locked', '--offline', '-p', 'float-view-windows'], {
    cwd: core,
    stdio: 'inherit',
  });
}

export function windowsLaunch(root?: string, environment = process.env) {
  const executable = environment.FLOAT_VIEW_WINDOWS_EXE
    ? resolve(environment.FLOAT_VIEW_WINDOWS_EXE)
    : join(core, 'target/debug/float-view-windows.exe');
  const env = { ...environment };
  if (!root) return { executable, env };
  // Windows environment keys are case insensitive.
  for (const key of Object.keys(env)) {
    if (['LOCALAPPDATA', 'FLOAT_VIEW_TEST_EXPORT'].includes(key.toUpperCase())) delete env[key];
  }
  env.LOCALAPPDATA = root;
  env.FLOAT_VIEW_TEST_EXPORT = root;
  return { executable, env };
}

export const windowsPhysicalTarget: PhysicalTarget = {
  name: 'windows-physical',
  platform: 'windows',
  productionBluetooth: true,
  async prepareSuite() {
    buildWindows();
    root = mkdtempSync(join(tmpdir(), 'float-view-windows-'));
  },
  async start() {
    if (!root || child) throw new Error('Invalid Windows host lifecycle');
    const { executable, env } = windowsLaunch(root);
    const desktop = this.platform === 'windows-desktop';
    child = spawn(executable, [desktop ? '--desktop-test' : '--exit-on-stdin-close'], {
      env,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    port = await browserReadiness(child, desktop ? 35000 : 10000);
    return this.endpoint();
  },
  async endpoint() {
    if (!port) throw new Error('Windows host is not running');
    return forwardedBootstrap(port, port);
  },
  async stop() {
    port = 0;
    const host = child;
    child = undefined;
    if (!host?.pid) return;
    if (host.exitCode !== null || host.signalCode !== null) throw new Error('Windows host exited unexpectedly');
    const stopped = once(host, 'exit');
    const kill = setTimeout(() => host.kill(), 10_000);
    host.stdin!.end();
    try {
      const [code] = await stopped;
      if (code !== 0) throw new Error('Windows host shutdown failed');
    } finally {
      clearTimeout(kill);
    }
  },
  async finishSuite() {
    try {
      await this.stop();
    } finally {
      if (root) await rm(root, { recursive: true, force: true, maxRetries: 10 });
      root = undefined;
    }
  },
};

export const windowsDesktopTarget: PhysicalTarget = {
  ...windowsPhysicalTarget,
  name: 'windows-desktop-physical',
  platform: 'windows-desktop',
  async background() {
    if (!child?.pid || !port) throw new Error('Windows window not running');
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `if (!(Get-Process -Id ${child.pid}).CloseMainWindow()) { exit 1 }`,
      ],
      { timeout: 8000 }
    );
    await waitForWindowClose(child, port);
    port = 0;
  },
  async verifyFilePresentation() {
    if (!child?.pid || !root) throw new Error('Windows host is not running');
    if (!/\.csv$/im.test(await windowsExportContents(root))) throw new Error('Missing CSV in the presented archive');
  },
  async foreground() {
    if (!child || !root || child.exitCode !== null || child.signalCode !== null)
      throw new Error('Windows host exited in background');
    const { executable, env } = windowsLaunch(root);
    execFileSync(executable, ['--desktop-test'], { env, timeout: 8000 });
    port = await browserReadiness(child, 35000);
  },
};

// The debug host accepts its own Save dialog only in the disposable root.
// Wait for atomic publication before checking the actual archive.
export async function windowsExportContents(root: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const files = readdirSync(root).filter((file) => file.endsWith('.zip'));
    if (files.length > 1) throw new Error('Unexpected extra exported archive');
    if (files.length) {
      const tar = join(process.env.SystemRoot!, 'System32/tar.exe');
      return execFileSync(tar, ['-tf', files[0]!], { cwd: root, encoding: 'utf8', timeout: 5000 });
    }
    await delay(100);
  }
  throw new Error('Missing export from the Windows Save dialog');
}

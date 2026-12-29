import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserReadiness, forwardedBootstrap } from '../src/native-endpoint.ts';
import type { PhysicalTarget } from '../src/suite.ts';

const core = fileURLToPath(new URL('../../backends/core/', import.meta.url));
let root: string | undefined;
let child: ChildProcess | undefined;
let port = 0;

export function buildWindows() {
  if (process.platform !== 'win32') throw new Error('Windows host requires Windows');
  if (!process.env.FLOAT_VIEW_WINDOWS_EXE)
    execFileSync('cargo', ['build', '--locked', '--offline', '-p', 'float-view-windows'], {
      cwd: core,
      stdio: 'inherit',
    });
}

export function windowsLaunch(root: string) {
  const executable = process.env.FLOAT_VIEW_WINDOWS_EXE
    ? resolve(process.env.FLOAT_VIEW_WINDOWS_EXE)
    : join(core, 'target/debug/float-view-windows.exe');
  const env = { ...process.env };
  // Windows environment keys are case insensitive.
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'LOCALAPPDATA') delete env[key];
  env.LOCALAPPDATA = root;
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
    child = spawn(executable, ['--exit-on-stdin-close'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    port = await browserReadiness(child);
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
      if (root) rmSync(root, { recursive: true, force: true, maxRetries: 3 });
      root = undefined;
    }
  },
};

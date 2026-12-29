import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignedPort, forwardedBootstrap } from '../src/native-endpoint.ts';
import type { PhysicalTarget } from '../src/suite.ts';

const core = fileURLToPath(new URL('../../backends/core/', import.meta.url));
let root: string | undefined;
let child: ChildProcess | undefined;
let port = 0;

export function buildLinux(desktop = false) {
  if (process.platform !== 'linux') throw new Error('Linux host requires Linux');
  const frontend = join(core, '../../frontend');
  if (!existsSync(join(frontend, 'build/index.html'))) {
    execFileSync('npm', ['run', 'build'], { cwd: frontend, stdio: 'inherit' });
  }
  execFileSync(
    'cargo',
    ['build', '--locked', '--offline', '-p', 'float-view-linux', ...(desktop ? ['--features', 'desktop'] : [])],
    {
      cwd: core,
      stdio: 'inherit',
    }
  );
}

export function launchLinux(env: NodeJS.ProcessEnv) {
  return spawn(join(core, 'target/debug/float-view-linux'), [], { env, stdio: ['ignore', 'pipe', 'inherit'] });
}

export async function linuxReadiness(host: ChildProcess) {
  const line = await new Promise<string>((resolve, reject) => {
    let data = '';
    const finish = (error?: Error) => {
      clearTimeout(timer);
      host.off('error', finish);
      host.off('exit', exited);
      host.stdout!.off('data', receive);
      if (error) reject(error);
      else resolve(data.trim());
    };
    const exited = () => finish(new Error('Linux host exited during startup'));
    const receive = (chunk: Buffer) => {
      data += chunk.toString();
      if (data.length > 128) return finish(new Error('Invalid Linux readiness'));
      if (data.includes('\n')) finish();
    };
    const timer = setTimeout(() => finish(new Error('Linux startup timed out')), 10000);
    host.once('error', finish);
    host.once('exit', exited);
    host.stdout!.on('data', receive);
  });
  return assignedPort(/^http:\/\/127\.0\.0\.1:(\d+)$/.exec(line)?.[1] ?? '');
}

export const linuxPhysicalTarget: PhysicalTarget = {
  name: 'linux-physical',
  platform: 'linux',
  productionBluetooth: true,
  async prepareSuite() {
    buildLinux();
    root = mkdtempSync(join(tmpdir(), 'float-view-linux-'));
  },
  async start() {
    if (!root || child) throw new Error('Invalid Linux host lifecycle');
    child = launchLinux({ ...process.env, XDG_DATA_HOME: root });
    port = await linuxReadiness(child);
    return this.endpoint();
  },
  async endpoint() {
    if (!port) throw new Error('Linux host is not running');
    return forwardedBootstrap(port, port);
  },
  async stop() {
    port = 0;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit');
      const kill = setTimeout(() => child?.kill('SIGKILL'), 10_000);
      child.kill('SIGTERM');
      try {
        await stopped;
      } finally {
        clearTimeout(kill);
      }
    }
    child = undefined;
  },
  async finishSuite() {
    await this.stop();
    if (root) rmSync(root, { recursive: true, force: true });
    root = undefined;
  },
};

const desktopId = 'fail.acheron.floatview.Test';
function desktopEnv() {
  if (!root) throw new Error('Linux desktop suite not prepared');
  return { ...process.env, XDG_DATA_HOME: root, FLOAT_VIEW_LINUX_TEST: '1' };
}

function desktopAction(action: 'close-window' | 'quit') {
  execFileSync(
    'gdbus',
    [
      'call',
      '--session',
      '--dest',
      desktopId,
      '--object-path',
      '/' + desktopId.replaceAll('.', '/'),
      '--method',
      'org.gtk.Actions.Activate',
      action,
      '[]',
      '{}',
    ],
    { timeout: 3000 }
  );
}

export async function quitDesktop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) throw new Error('Linux host is not running');
  const exit = once(child, 'exit', { signal: AbortSignal.timeout(8000) });
  desktopAction('quit');
  const [code] = await exit;
  if (code !== 0) throw new Error('Linux desktop shutdown failed');
  await linuxPhysicalTarget.stop();
}

// Exercise the native application's normal close, activation and shutdown paths.
// Only the debug application ID and stdout readiness are test-specific.
export const linuxDesktopTarget: PhysicalTarget = {
  ...linuxPhysicalTarget,
  name: 'linux-desktop-physical',
  platform: 'linux-desktop',
  async prepareSuite() {
    buildLinux(true);
    root = mkdtempSync(join(tmpdir(), 'float-view-desktop-'));
  },
  async start() {
    if (child) throw new Error('Linux host already running');
    child = launchLinux(desktopEnv());
    port = await linuxReadiness(child);
    return this.endpoint();
  },
  async background() {
    if (!child || !port) throw new Error('Linux window not running');
    desktopAction('close-window');
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('Linux host exited on close');
      try {
        await fetch('http://127.0.0.1:' + port + '/', { method: 'HEAD', signal: AbortSignal.timeout(1000) });
      } catch (err) {
        if (!(err instanceof TypeError) || (err.cause as NodeJS.ErrnoException)?.code !== 'ECONNREFUSED') throw err;
        port = 0;
        return;
      }
    }
    throw new Error('Linux listener still running after close');
  },
  async foreground() {
    if (!child || child.exitCode !== null || child.signalCode !== null)
      throw new Error('Linux host exited in background');
    execFileSync(join(core, 'target/debug/float-view-linux'), [], { env: desktopEnv(), timeout: 5000 });
    port = await linuxReadiness(child);
  },
};

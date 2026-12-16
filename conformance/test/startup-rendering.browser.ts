import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chromium, webkit, type Page } from 'playwright';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { accentPresets, defaultAccent } from '../../frontend/src/lib/backend/contract.ts';

const source = await readFile(new URL('../../frontend/src/app.html', import.meta.url), 'utf8');
const builtHTML = await readFile(new URL('../../frontend/build/index.html', import.meta.url), 'utf8');
const stylesheet = [...builtHTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n');
assert.ok(stylesheet.includes('--app-canvas'), 'Build the frontend before running startup rendering checks');
// Keep the early paint probe separate from app initialization, using the actual
// prerendered startup script and resolving the controller's imports as Vite does.
const startup = builtHTML.match(/<script>[\s\S]*?<\/script>/)?.[0];
assert.ok(startup && startup.includes('float-view-accent'));
const template = source.replace(/<script>[\s\S]*?<\/script>/, () => startup);
const lib = fileURLToPath(new URL('../../frontend/src/lib/', import.meta.url));
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  resolve: { alias: { $lib: lib } },
  build: {
    write: false,
    lib: { entry: lib + 'app/theme.ts', formats: ['es'], fileName: 'theme' },
  },
});
const output = Array.isArray(bundle) ? bundle[0] : bundle;
assert.ok(output && 'output' in output);
const theme = output.output[0].code;
const colors = { light: 'rgb(248, 250, 252)', dark: 'rgb(2, 6, 23)' };
const symbolColors = { light: 'rgb(20, 184, 166)', dark: 'rgb(45, 212, 191)' };

async function loadingColor(page: Page) {
  return page
    .getByRole('status', { name: 'Loading Float View' })
    .evaluate((element) => getComputedStyle(element).color);
}

async function appearance(page: Page) {
  return page.evaluate(() => ({
    background: getComputedStyle(document.documentElement).backgroundColor,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    theme: document.documentElement.dataset.theme,
    meta: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
  }));
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: real early HTML canvas and authoritative theme reconciliation`, { timeout: 90_000 }, async (t) => {
    // No application stylesheet or modules arrive until the test explicitly loads them.
    const html = template.replace('%sveltekit.head%', '').replace('%sveltekit.body%', '<main>Startup probe</main>');
    const server = createServer((request, response) => {
      const path = request.url;
      response.setHeader(
        'Content-Type',
        path === '/theme.js' ? 'text/javascript' : path === '/app.css' ? 'text/css' : 'text/html'
      );
      response.end(path === '/theme.js' ? theme : path === '/app.css' ? stylesheet : html);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    t.after(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
    const browser = await engine.launch();
    try {
      for (const system of ['light', 'dark'] as const) {
        for (const hint of [null, 'system', 'light', 'dark', 'invalid', 'throw']) {
          await t.test(`${system} system, ${hint ?? 'missing'} hint`, async () => {
            const context = await browser.newContext({ colorScheme: system });
            try {
              const accent =
                hint === 'invalid' ? 'constructor' : accentPresets.find((p) => p.value !== defaultAccent)!.value;
              await context.addInitScript(
                ({ hint, accent }) => {
                  if (hint === 'throw') {
                    Object.defineProperty(window, 'localStorage', {
                      get() {
                        throw new Error('Storage unavailable');
                      },
                    });
                  } else if (hint !== null) {
                    localStorage.setItem('float-view-theme', hint);
                    localStorage.setItem('float-view-accent', accent);
                  }
                },
                { hint, accent }
              );
              const page = await context.newPage();
              const errors: string[] = [];
              page.on('pageerror', (error) => errors.push(error.message));
              await page.goto(`http://127.0.0.1:${address.port}`);
              const initial = hint === 'light' || hint === 'dark' ? hint : system;
              assert.deepEqual(await appearance(page), {
                background: colors[initial],
                scheme: initial,
                theme: initial,
                meta: initial === 'dark' ? '#020617' : '#f8fafc',
              });
              assert.equal(
                await page.evaluate(() => document.documentElement.dataset.accent),
                !hint || hint === 'invalid' || hint === 'throw' ? defaultAccent : accent
              );
              const loading = page.getByRole('status', { name: 'Loading Float View' });
              assert.equal(await loading.isVisible(), true);
              assert.equal(await loading.innerText(), 'Loading…');
              assert.equal(await loadingColor(page), symbolColors[initial]);
              const position = await loading.evaluate((element) => {
                const symbol = element.querySelector('#loading-symbol')!.getBoundingClientRect();
                const message = element.querySelector('p')!.getBoundingClientRect();
                return {
                  centerX: (symbol.left + symbol.right) / 2,
                  centerY: (symbol.top + message.bottom) / 2,
                  width: innerWidth,
                  height: innerHeight,
                };
              });
              assert.ok(Math.abs(position.centerX - position.width / 2) < 1);
              assert.ok(Math.abs(position.centerY - position.height / 2) < 1);
              // Apply the actual application CSS and controller only after checking early paint.
              await page.addStyleTag({ url: `http://127.0.0.1:${address.port}/app.css` });
              const authoritative = initial === 'dark' ? 'light' : 'dark';
              await page.evaluate(async (authoritative) => {
                const modulePath = '/theme.js';
                const { ThemeController, browserThemeEnvironment } = await import(modulePath);
                const controller = new ThemeController(browserThemeEnvironment());
                const stop = controller.start();
                Object.assign(window, { startupProbe: { controller, stop } });
                controller.reconcile(authoritative);
              }, authoritative);
              assert.equal((await appearance(page)).background, colors[authoritative]);
              assert.equal(await loadingColor(page), symbolColors[authoritative]);
              if (hint !== 'throw') {
                assert.equal(await page.evaluate(() => localStorage.getItem('float-view-theme')), authoritative);
              }
              // Explicit preferences survive OS changes; system re-selection uses the new OS value.
              const changedSystem = system === 'dark' ? 'light' : 'dark';
              await page.emulateMedia({ colorScheme: changedSystem });
              assert.equal((await appearance(page)).background, colors[authoritative]);
              assert.equal(await loadingColor(page), symbolColors[authoritative]);
              await page.evaluate(() => {
                const probe = (
                  window as unknown as {
                    startupProbe: { controller: { reconcile(value: string): void }; stop(): void };
                  }
                ).startupProbe;
                probe.controller.reconcile('system');
              });
              await page.waitForFunction(
                (expected) => document.documentElement.dataset.theme === expected,
                changedSystem
              );
              assert.equal((await appearance(page)).background, colors[changedSystem]);
              assert.equal(await loadingColor(page), symbolColors[changedSystem]);
              await page.evaluate(() => {
                (window as unknown as { startupProbe: { stop(): void } }).startupProbe.stop();
              });
              await page.emulateMedia({ colorScheme: system });
              assert.equal((await appearance(page)).background, colors[changedSystem]);
              assert.equal(await loadingColor(page), symbolColors[changedSystem]);
              assert.deepEqual(errors, []);
            } finally {
              await context.close();
            }
          });
        }
      }
    } finally {
      await browser.close();
    }
  });
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: production loading covers slow startup and clears for failure`, { timeout: 30_000 }, async (t) => {
    let bootstrapRequests = 0;
    let nextBootstrap: (() => void) | undefined;
    let releaseBootstrap: (() => void) | undefined;
    let bootstrapStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      bootstrapStarted = resolve;
    });
    const server = createServer((request, response) => {
      if (request.url === '/api/bootstrap') {
        bootstrapRequests++;
        releaseBootstrap = () => {
          response.writeHead(503, { 'Content-Type': 'application/json' });
          response.end('{}');
        };
        bootstrapStarted();
        nextBootstrap?.();
        nextBootstrap = undefined;
      } else {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        response.end(builtHTML);
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ colorScheme: 'dark' });
      await page.goto(`http://127.0.0.1:${address.port}`, { waitUntil: 'commit' });
      await started;
      const loading = page.getByRole('status', { name: 'Loading Float View' });
      assert.equal(await loading.isVisible(), true);
      releaseBootstrap!();
      await page.getByRole('alert').waitFor({ state: 'visible' });
      assert.equal(
        await page.getByRole('alert').innerText(),
        'Could not connect to Float View. Try again. If the problem continues, close and reopen the app.'
      );
      assert.equal(await page.getByRole('button', { name: 'Try again', exact: true }).isVisible(), true);
      assert.equal(await loading.isVisible(), false);
      assert.equal(await page.getByRole('link', { name: 'settings', exact: true }).isVisible(), true);
      assert.equal((await appearance(page)).background, colors.dark);
      const retry = page.getByRole('button', { name: 'Try again', exact: true });
      await retry.dispatchEvent('pointerdown', { pointerId: 7, button: 2, isPrimary: true });
      await retry.dispatchEvent('pointerup', { pointerId: 7, button: 2, isPrimary: true });
      await retry.dispatchEvent('pointerdown', { pointerId: 8, button: 0, isPrimary: false });
      await retry.dispatchEvent('pointerup', { pointerId: 8, button: 0, isPrimary: false });
      await retry.dispatchEvent('pointerdown', { pointerId: 9, button: 0, isPrimary: true });
      await retry.dispatchEvent('pointercancel', { pointerId: 9 });
      assert.equal(bootstrapRequests, 1);
      for (const activation of ['pointer', 'keyboard']) {
        const nextRequest = new Promise<void>((resolve) => {
          nextBootstrap = resolve;
        });
        if (activation === 'pointer') await retry.click();
        else {
          await retry.focus();
          await page.keyboard.press('Enter');
        }
        await nextRequest;
        releaseBootstrap!();
        await page.getByRole('alert').waitFor({ state: 'visible' });
      }
      assert.equal(bootstrapRequests, 3, 'Each activation makes one retry');
    } finally {
      await browser.close();
    }
  });
}

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: embedded saved appearance survives a new origin and stale storage`, async (t) => {
    const server = createServer((request, response) => {
      if (request.url === '/theme.js') {
        response.setHeader('Content-Type', 'text/javascript');
        response.end(theme);
      } else {
        const preference = request.url?.slice(1) ?? 'dark';
        response.setHeader('Content-Type', 'text/html');
        response.end(
          template
            .replace('data-native-appearance', `data-startup-theme="${preference}" data-startup-accent="rose"`)
            .replace('%sveltekit.head%', '')
            .replace('%sveltekit.body%', '<main>Probe</main>')
        );
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const browser = await engine.launch();
    try {
      for (const system of ['light', 'dark'] as const) {
        for (const preference of ['light', 'dark', 'system']) {
          for (const storage of ['missing', 'stale', 'throw']) {
            const context = await browser.newContext({ colorScheme: system });
            try {
              await context.addInitScript((storage) => {
                if (storage === 'throw')
                  Object.defineProperty(window, 'localStorage', {
                    get() {
                      throw new Error('Unavailable');
                    },
                  });
                if (storage === 'stale') {
                  localStorage.setItem('float-view-theme', 'light');
                  localStorage.setItem('float-view-accent', 'blue');
                }
              }, storage);
              const page = await context.newPage();
              await page.goto(`http://127.0.0.1:${address.port}/${preference}`);
              const expected = preference === 'system' ? system : preference;
              assert.equal((await appearance(page)).theme, expected);
              assert.equal((await appearance(page)).background, colors[expected as keyof typeof colors]);
              assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'rose');
              await page.evaluate(async () => {
                const modulePath = '/theme.js';
                const { ThemeController, browserThemeEnvironment } = await import(modulePath);
                new ThemeController(browserThemeEnvironment()).start();
              });
              assert.equal((await appearance(page)).theme, expected, 'Controller must not revert embedded appearance');
              assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'rose');
            } finally {
              await context.close();
            }
          }
        }
      }
    } finally {
      await browser.close();
    }
  });
}

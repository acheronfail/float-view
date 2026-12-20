import tailwindcss from '@tailwindcss/vite';
import { icons as lucideIcons } from '@iconify-json/lucide';
import presetIcons from '@unocss/preset-icons';
import UnoCSS from 'unocss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import { MOCK_BACKEND_PORT, startMockServer, stopMockServer } from './backend-mock';
import { iconClasses } from './src/lib/ui/icon';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isNightlyVersion, parseVersion } from '../.github/scripts/version';

let revision: string | null = null;
try {
  revision = execFileSync('git', ['describe', '--always', '--dirty', '--exclude=*', '--abbrev=40'], {
    cwd: import.meta.dirname,
    encoding: 'utf8',
  }).trim();
} catch {
  // Source archives can be built without Git metadata.
}
const version = process.env.FLOAT_VIEW_VERSION ?? null;
export function frontendBuildInfo(version: string | null, revision: string | null) {
  if (version !== null) parseVersion(version);
  return { version, revision, showRevision: version === null || isNightlyVersion(version) };
}
const buildInfo = frontendBuildInfo(version, revision);

export const DEVELOPMENT_PORT = 11002;
export const MOCK_BACKEND_ORIGIN = `http://127.0.0.1:${MOCK_BACKEND_PORT}`;

export function backendProxyOrigin(target: string, incomingOrigin: string | undefined): string | undefined {
  if (!incomingOrigin) return undefined;
  return target === MOCK_BACKEND_ORIGIN ? incomingOrigin : target;
}

export function selectedBackendOrigin(environment: NodeJS.ProcessEnv = process.env): string {
  const value = environment.FLOAT_VIEW_DEV_BACKEND_ORIGIN ?? MOCK_BACKEND_ORIGIN;
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== '/') {
    throw new Error('FLOAT_VIEW_DEV_BACKEND_ORIGIN must be an http://127.0.0.1:<port> origin');
  }
  return url.origin;
}

export function backendProxy(
  target: string,
  timeout = 5_000,
  authOrigin = selectedBackendOrigin({
    FLOAT_VIEW_DEV_BACKEND_ORIGIN: process.env.FLOAT_VIEW_DEV_BACKEND_AUTH_ORIGIN ?? target,
  })
): ProxyOptions {
  return {
    target,
    ws: true,
    changeOrigin: true,
    rewriteWsOrigin: false,
    timeout,
    proxyTimeout: timeout,
    configure(proxy) {
      // Native loopback hosts validate the application origin, not the Vite
      // development origin. HTTP proxying does not apply http-proxy's
      // WebSocket origin rewrite, so forward the target origin explicitly for
      // native backends. The mock backend intentionally authenticates the
      // browser development origin and must retain its incoming value.
      if (target !== MOCK_BACKEND_ORIGIN) {
        proxy.on('proxyReq', (request, incoming) => {
          const origin = backendProxyOrigin(authOrigin, incoming.headers.origin);
          if (origin) request.setHeader('Origin', origin);
        });
      }
      // http-proxy does not relay a non-101 response received by its WebSocket
      // client. Forward it explicitly so authentication failures stay bounded.
      proxy.on('proxyReqWs', (request, incoming, socket) => {
        const origin = backendProxyOrigin(authOrigin, incoming.headers.origin);
        if (origin) request.setHeader('Origin', origin);
        request.once('response', (response) => {
          const status = `HTTP/1.1 ${response.statusCode ?? 500} ${response.statusMessage ?? 'WebSocket rejected'}`;
          const headers: string[] = [];
          for (let index = 0; index < response.rawHeaders.length; index += 2) {
            headers.push(`${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}`);
          }
          socket.write(`${status}\r\n${headers.join('\r\n')}\r\n\r\n`);
          response.pipe(socket);
        });
      });
    },
  };
}

function mockBackend(target: string): Plugin {
  return {
    name: 'float-view-mock-backend',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.VITEST || target !== MOCK_BACKEND_ORIGIN) return;
      await startMockServer(MOCK_BACKEND_PORT);
      server.httpServer?.once('close', () => void stopMockServer());
    },
  };
}

// Check the actual client chunks, not just package.json dependencies: Svelte and
// other build dependencies can contribute runtime code to the shipped HTML.
function checkBundledNotices(): Plugin {
  let ssr = false;
  return {
    name: 'float-view-bundled-notices',
    apply: 'build',
    configResolved(config) {
      ssr = Boolean(config.build.ssr);
    },
    generateBundle(_options, bundle) {
      if (ssr) return;
      const notices = readFileSync(new URL('../THIRD_PARTY_NOTICES.txt', import.meta.url), 'utf8');
      const packages = new Set<string>();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const [id, module] of Object.entries(chunk.modules)) {
          if (!module.renderedLength || !id.includes('/node_modules/')) continue;
          const relative = id.split('/node_modules/').at(-1)!;
          const parts = relative.split('/');
          packages.add(parts.slice(0, relative.startsWith('@') ? 2 : 1).join('/'));
        }
      }
      for (const name of packages) {
        const { version } = JSON.parse(
          readFileSync(new URL(`./node_modules/${name}/package.json`, import.meta.url), 'utf8')
        );
        if (!notices.includes(`Frontend: ${name} ${version}\n`)) {
          this.error(`Missing reviewed runtime notices for bundled ${name} ${version}`);
        }
      }
    },
  };
}

const backendOrigin = selectedBackendOrigin();

export default defineConfig({
  define: {
    __FLOAT_VIEW_BUILD_INFO__: JSON.stringify(buildInfo),
  },
  plugins: [
    mockBackend(backendOrigin),
    checkBundledNotices(),
    tailwindcss(),
    UnoCSS({
      safelist: Object.values(iconClasses),
      presets: [
        presetIcons({
          mode: 'mask',
          collections: {
            lucide: () => lucideIcons,
            'float-view': {
              'stop-circle': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>
                <rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor"/>
              </svg>`,
              'remote-tilt': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="4.5"/>
                <path d="m3 16 5-2.2m8-3.6L21 8"/>
              </svg>`,
              flywheel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <circle cx="12" cy="12" r="4.5"/>
                <path d="M12 2v5.5m0 9V22"/>
              </svg>`,
            },
          },
          extraProperties: {
            display: 'inline-block',
            'vertical-align': 'middle',
          },
        }),
      ],
    }),
    sveltekit(),
  ],

  build: {
    rollupOptions: {
      output: {
        hashCharacters: 'hex',
      },
    },
  },

  server: {
    host: '127.0.0.1',
    port: DEVELOPMENT_PORT,
    strictPort: true,
    proxy: {
      '/api/app-import': backendProxy(backendOrigin, 10 * 60_000),
      '/api/app-export': backendProxy(backendOrigin, 10 * 60_000),
      '/api/session-export': backendProxy(backendOrigin, 10 * 60_000),
      '/api': backendProxy(backendOrigin),
    },
  },

  test: {
    expect: { requireAssertions: true },
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,ts}'],
  },
});

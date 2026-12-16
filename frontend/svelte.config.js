import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

import accents from '../backends/core/product-store/src/accents.json' with { type: 'json' };

// app.html selects the saved accent before the application bundle runs.
process.env.PUBLIC_ACCENT_IDS = Object.keys(accents.choices).join(',');
process.env.PUBLIC_DEFAULT_ACCENT = accents.default;

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://svelte.dev/docs/kit/integrations
  // for more information about preprocessors
  preprocess: vitePreprocess(),

  kit: {
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      fallback: undefined,
      precompress: false,
      strict: true,
    }),
    output: {
      bundleStrategy: 'inline',
    },
    router: {
      type: 'hash',
    },
    prerender: {
      crawl: false,
      entries: ['/'],
    },
  },
};

export default config;

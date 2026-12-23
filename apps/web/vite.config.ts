import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** The build's git commit (read-only), for Settings › About (U15); "dev" outside a checkout. */
function gitShortSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

/**
 * Records which modules each output chunk holds in `.cache/chunks.json` (git-ignored, outside
 * `dist`, so it's never deployed or precached). `scripts/check-bundle.mjs` reads it to tell the
 * Recharts chunks from the app's own (UX_PLAN U16.2). A dependency's modules are listed by package.
 */
function chunkModules(): Plugin {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const label = (id: string) => {
    const pkg = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id);
    return pkg ? `npm:${pkg[1]}` : relative(root, id);
  };
  return {
    name: 'mm-chunk-modules',
    apply: 'build',
    writeBundle(options, bundle) {
      // Not for the offline cold start's own build (e2e/40), which goes elsewhere.
      if (options.dir !== join(root, 'dist')) return;
      const chunks = Object.values(bundle)
        .filter((c) => c.type === 'chunk')
        .map((c) => ({
          fileName: c.fileName,
          isEntry: c.isEntry,
          isDynamicEntry: c.isDynamicEntry,
          modules: [...new Set(c.moduleIds.map(label))],
        }));
      mkdirSync(new URL('.cache/', import.meta.url), { recursive: true });
      writeFileSync(
        new URL('.cache/chunks.json', import.meta.url),
        `${JSON.stringify({ builtAt: new Date().toISOString(), chunks }, null, 1)}\n`,
      );
    },
  };
}

export default defineConfig({
  // Parallel end-to-end groups each keep their own dependency cache.
  ...(process.env.VITE_CACHE_DIR ? { cacheDir: process.env.VITE_CACHE_DIR } : {}),
  define: {
    __APP_VERSION__: JSON.stringify(gitShortSha()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    tailwindcss(),
    chunkModules(),
    // Installable app (PLAN 2.9–2.10). The service worker caches the app shell only:
    // never `/api` responses (data comes from the persisted query cache instead).
    VitePWA({
      // Ask before switching to a new version ("New version available — Reload").
      registerType: 'prompt',
      // Registered from the app (components/app-updates.tsx) via virtual:pwa-register/react.
      injectRegister: false,
      // The whole site is behind Cloudflare Access, so the manifest must be fetched with the
      // login cookie (crossorigin="use-credentials"); otherwise Access redirects it to the login.
      useCredentials: true,
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'MoneyManager',
        short_name: 'Money',
        description: 'Personal finance: accounts, expenses and month-end tally',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f4f4f6',
        theme_color: '#f4f4f6',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // Launch images are read by iOS when the icon is added, not by the app.
        globIgnores: ['splash/**'],
        // App routes (/transactions, /add, …) load the cached index.html. Not these paths:
        // the API, Cloudflare Access's own pages, and the "log in again" reload (?relogin=),
        // which must reach the network so Access can redirect to the Google login.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//, /[?&]relogin=/],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      // No service worker in `vite` dev or E2E runs; the virtual module becomes a no-op.
      devOptions: { enabled: false },
    }),
  ],
  // Imported only once a statement is picked: found then, the dev server would reload the page.
  optimizeDeps: { include: ['@mm/parsers > xlsx'] },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // In development the API Worker runs separately on :8787 (`pnpm dev` starts both).
    // End-to-end tests point this at their own API server through API_PORT.
    proxy: { '/api': `http://localhost:${process.env.API_PORT ?? '8787'}` },
  },
});

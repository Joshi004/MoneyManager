import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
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

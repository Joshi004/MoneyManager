import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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

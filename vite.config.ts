/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { securityHeaders } from './src/lib/securityHeadersPlugin';
import { webManifest } from './src/lib/webManifest';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Fails a production build without VITE_SUPABASE_URL (no CSP otherwise).
      securityHeaders(env.VITE_SUPABASE_URL, mode),
      // Own service worker (src/sw/sw.ts) with the precached app shell; it is
      // registered by src/lib/registerServiceWorker.ts, not by the plugin.
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src/sw',
        filename: 'sw.ts',
        injectRegister: false,
        manifest: webManifest,
        // globPatterns already precaches the icons from public/.
        includeManifestIcons: false,
        injectManifest: {
          // A classic (non-module) worker for older iOS Safari.
          rollupFormat: 'iife',
          globPatterns: ['**/*.{js,css,html,png,svg,ico}'],
        },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'node',
            environment: 'node',
            include: [
              'src/**/*.test.ts',
              'supabase/functions/**/*.test.ts',
              'workers/**/*.test.ts',
            ],
          },
        },
        {
          extends: true,
          test: {
            name: 'jsdom',
            environment: 'jsdom',
            include: ['src/**/*.test.tsx'],
            setupFiles: ['./src/test/setup.ts'],
          },
        },
      ],
    },
  };
});

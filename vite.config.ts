/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { headersFile } from './src/lib/securityHeaders';
import { webManifest } from './src/lib/webManifest';

// Writes dist/_headers (CSP, Referrer-Policy, nosniff) for Cloudflare's static
// assets, with the Supabase URL from the build env.
function securityHeaders(supabaseUrl: string | undefined): Plugin {
  return {
    name: 'security-headers',
    apply: 'build',
    generateBundle() {
      if (!supabaseUrl) {
        this.warn('VITE_SUPABASE_URL is not set: no _headers file written');
        return;
      }
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(supabaseUrl) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      tailwindcss(),
      securityHeaders(env.VITE_SUPABASE_URL),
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

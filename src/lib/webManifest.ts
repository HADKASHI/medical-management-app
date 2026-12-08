import type { ManifestOptions } from 'vite-plugin-pwa';

// The web app manifest (stack.md#frontend): installed from the iPhone Home
// Screen and opened standalone. Icons are plain placeholders in public/.

export const THEME_COLOR = '#0f766e';
export const APPLE_TOUCH_ICON = 'apple-touch-icon.png';

export const webManifest: Partial<ManifestOptions> = {
  name: 'Medical Management',
  short_name: 'Medical',
  description: 'Medication, authorization and appointment tracker',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: THEME_COLOR,
  background_color: '#ffffff',
  icons: [
    { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

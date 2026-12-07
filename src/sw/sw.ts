/// <reference lib="webworker" />
// The app's service worker (stack.md#frontend), built by vite-plugin-pwa in
// injectManifest mode to /sw.js. It precaches the app shell so the app opens
// offline (read-only), serves index.html for every in-app navigation, and
// holds the push handlers.
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { registerHandlers } from './handlers';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<PrecacheEntry | string> };

// A new version takes over at once; the page reloads (registerServiceWorker.ts).
void self.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

registerHandlers(self);

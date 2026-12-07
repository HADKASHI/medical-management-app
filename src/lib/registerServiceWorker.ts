// Registers the app's service worker (src/sw/sw.ts, built to /sw.js). The new
// worker activates at once (skipWaiting + clientsClaim), so when it takes over
// a page an older version controlled, the page reloads once to run the new
// app shell. The first install does not reload.

export interface ServiceWorkerContainerLike {
  readonly controller: object | null;
  register(url: string, options: { scope: string }): Promise<unknown>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

export async function registerServiceWorker(
  container: ServiceWorkerContainerLike,
  reload: () => void,
): Promise<void> {
  const hadController = container.controller !== null;
  let reloading = false;
  container.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    reload();
  });

  try {
    await container.register('/sw.js', { scope: '/' });
  } catch (error) {
    console.warn('Service worker registration failed', error);
  }
}

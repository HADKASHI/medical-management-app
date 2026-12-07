// The service worker's `push` and `notificationclick` handlers as plain
// functions (testing.md#conventions), typed against the small slice of the
// service worker API they use so they compile and test outside a worker.
//
// Skeleton: the reminder payload and its deep links are built in #34. A push
// shows a notification; tapping it opens (or focuses) the app at its url.

export const DEFAULT_TITLE = 'Medical Management';

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface PushEventLike extends ExtendableEventLike {
  data: { json(): unknown } | null;
}

export interface NotificationClickEventLike extends ExtendableEventLike {
  notification: { data: unknown; close(): void };
}

export interface RegistrationLike {
  showNotification(title: string, options: { body?: string; data: { url: string } }): Promise<void>;
}

export interface WindowClientLike {
  focus(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
}

export interface ClientsLike {
  matchAll(options: {
    type: 'window';
    includeUncontrolled: boolean;
  }): Promise<readonly WindowClientLike[]>;
  openWindow(url: string): Promise<unknown>;
}

interface PushPayload {
  title?: unknown;
  body?: unknown;
  url?: unknown;
}

// Only same-origin paths: a payload must not send the app to another site.
function appPath(url: unknown): string {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
}

function readPayload(event: PushEventLike): PushPayload {
  try {
    const payload = event.data?.json();
    return payload && typeof payload === 'object' ? (payload as PushPayload) : {};
  } catch {
    return {};
  }
}

export function handlePush(event: PushEventLike, registration: RegistrationLike): void {
  const payload = readPayload(event);
  const title = typeof payload.title === 'string' ? payload.title : DEFAULT_TITLE;
  const body = typeof payload.body === 'string' ? payload.body : undefined;
  event.waitUntil(
    registration.showNotification(title, { body, data: { url: appPath(payload.url) } }),
  );
}

export function handleNotificationClick(
  event: NotificationClickEventLike,
  clients: ClientsLike,
): void {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null | undefined;
  const url = appPath(data?.url);
  event.waitUntil(
    (async () => {
      const [open] = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        await open.navigate(url);
        await open.focus();
      } else {
        await clients.openWindow(url);
      }
    })(),
  );
}

export interface ServiceWorkerScopeLike {
  addEventListener(type: 'push', listener: (event: PushEventLike) => void): void;
  addEventListener(
    type: 'notificationclick',
    listener: (event: NotificationClickEventLike) => void,
  ): void;
  registration: RegistrationLike;
  clients: ClientsLike;
}

export function registerHandlers(scope: ServiceWorkerScopeLike): void {
  scope.addEventListener('push', (event) => handlePush(event, scope.registration));
  scope.addEventListener('notificationclick', (event) =>
    handleNotificationClick(event, scope.clients),
  );
}

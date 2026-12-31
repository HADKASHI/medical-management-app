// The service worker's `push` and `notificationclick` handlers as plain
// functions (testing.md#conventions), typed against the small slice of the
// service worker API they use so they compile and test outside a worker.
//
// A push carries the sender's Declarative Web Push JSON
// ({ web_push: 8030, notification: { title, body, navigate, tag, renotify } }). iOS
// 18.4+ shows it without running the worker; elsewhere handlePush shows the same
// notification and sets the Home Screen badge from `app_badge`. Tapping it opens (or focuses) the app at `navigate`, only
// within the app's own origin.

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
  showNotification(
    title: string,
    options: { body?: string; tag?: string; renotify?: boolean; data: { url: string } },
  ): Promise<void>;
}

/** The worker's navigator: the Badging API, where the platform has it. */
export interface BadgeLike {
  setAppBadge?(count: number): Promise<void>;
  clearAppBadge?(): Promise<void>;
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

interface DeclarativeNotification {
  title?: unknown;
  body?: unknown;
  navigate?: unknown;
  tag?: unknown;
  renotify?: unknown;
  app_badge?: unknown;
}

// Only this app's own pages: a payload must not send the app to another site.
// Returns a path (with query and hash) on `origin`, or '/'.
function appPath(url: unknown, origin: string): string {
  if (typeof url !== 'string') return '/';
  try {
    const parsed = new URL(url, origin);
    return parsed.origin === origin ? parsed.pathname + parsed.search + parsed.hash : '/';
  } catch {
    return '/';
  }
}

function readNotification(event: PushEventLike): DeclarativeNotification {
  try {
    const payload = event.data?.json() as { notification?: unknown } | null | undefined;
    const notification = payload?.notification;
    return notification && typeof notification === 'object'
      ? (notification as DeclarativeNotification)
      : {};
  } catch {
    return {};
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

function readBadge(value: unknown): number | undefined {
  const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : undefined;
}

/** Sets the badge to `count`, or clears it at 0. A failure never blocks the notification. */
export async function updateBadge(badge: BadgeLike | undefined, count: number): Promise<void> {
  try {
    if (count > 0) await badge?.setAppBadge?.(count);
    else await badge?.clearAppBadge?.();
  } catch {
    // The badge is best effort.
  }
}

export function handlePush(
  event: PushEventLike,
  registration: RegistrationLike,
  badge?: BadgeLike,
): void {
  const notification = readNotification(event);
  const count = readBadge(notification.app_badge);
  event.waitUntil(
    Promise.all([
      registration.showNotification(text(notification.title) ?? DEFAULT_TITLE, {
        body: text(notification.body),
        tag: text(notification.tag),
        // Browsers refuse renotify without a tag.
        ...(notification.renotify === true && text(notification.tag) ? { renotify: true } : {}),
        data: { url: text(notification.navigate) ?? '/' },
      }),
      count === undefined ? undefined : updateBadge(badge, count),
    ]),
  );
}

export function handleNotificationClick(
  event: NotificationClickEventLike,
  clients: ClientsLike,
  origin: string,
): void {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null | undefined;
  const url = appPath(data?.url, origin);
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
  location: { origin: string };
  navigator?: BadgeLike;
}

export function registerHandlers(scope: ServiceWorkerScopeLike): void {
  scope.addEventListener('push', (event) => handlePush(event, scope.registration, scope.navigator));
  scope.addEventListener('notificationclick', (event) =>
    handleNotificationClick(event, scope.clients, scope.location.origin),
  );
}

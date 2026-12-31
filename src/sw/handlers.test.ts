import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TITLE,
  handleNotificationClick,
  handlePush,
  registerHandlers,
  type NotificationClickEventLike,
  type PushEventLike,
  type WindowClientLike,
} from './handlers';

function fakePushEvent(payload: unknown): PushEventLike & { waited: Promise<unknown>[] } {
  const waited: Promise<unknown>[] = [];
  return {
    data: payload === undefined ? null : { json: () => payload },
    waitUntil: (p) => void waited.push(p),
    waited,
  };
}

function fakeClickEvent(data: unknown) {
  const waited: Promise<unknown>[] = [];
  const event: NotificationClickEventLike = {
    notification: { data, close: vi.fn() },
    waitUntil: (p) => void waited.push(p),
  };
  return { event, waited };
}

function fakeClients(windows: WindowClientLike[] = []) {
  return {
    matchAll: vi.fn(async () => windows),
    openWindow: vi.fn(async () => null),
  };
}

const ORIGIN = 'https://app.example.com';

// The sender's Declarative Web Push payload (supabase/functions/_shared/sender.ts).
function declarative(notification: Record<string, unknown>) {
  return { web_push: 8030, notification };
}

describe('handlePush', () => {
  it('shows the Declarative Web Push notification with its title, body, tag and url', async () => {
    const showNotification = vi.fn(async () => {});
    const event = fakePushEvent(
      declarative({
        title: 'Medication A due',
        body: 'Morning',
        navigate: `${ORIGIN}/due-doses`,
        tag: 'outbox-1',
      }),
    );

    handlePush(event, { showNotification });
    await Promise.all(event.waited);

    expect(showNotification).toHaveBeenCalledWith('Medication A due', {
      body: 'Morning',
      tag: 'outbox-1',
      data: { url: `${ORIGIN}/due-doses` },
    });
  });

  it('a repeated Dose Reminder replaces the previous notification and alerts again', async () => {
    const showNotification = vi.fn(async () => {});
    const event = fakePushEvent(
      declarative({ title: 'Medication A due', tag: 'dose-reminder', renotify: true }),
    );

    handlePush(event, { showNotification });
    await Promise.all(event.waited);

    expect(showNotification).toHaveBeenCalledWith(
      'Medication A due',
      expect.objectContaining({ tag: 'dose-reminder', renotify: true }),
    );
  });

  it('still shows a notification when the push has no payload', async () => {
    const showNotification = vi.fn(async () => {});
    const event = fakePushEvent(undefined);

    handlePush(event, { showNotification });
    await Promise.all(event.waited);

    expect(showNotification).toHaveBeenCalledWith(DEFAULT_TITLE, {
      body: undefined,
      tag: undefined,
      data: { url: '/' },
    });
  });

  it('updates the Home Screen badge from the push', async () => {
    const badge = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) };
    const event = fakePushEvent(declarative({ title: 'Medication A due', app_badge: '3' }));

    handlePush(event, { showNotification: vi.fn(async () => {}) }, badge);
    await Promise.all(event.waited);

    expect(badge.setAppBadge).toHaveBeenCalledWith(3);
  });

  it('clears the badge when the push says nothing is pending', async () => {
    const badge = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) };
    const event = fakePushEvent(declarative({ title: 'Medication A due', app_badge: '0' }));

    handlePush(event, { showNotification: vi.fn(async () => {}) }, badge);
    await Promise.all(event.waited);

    expect(badge.clearAppBadge).toHaveBeenCalled();
  });
});

describe('handleNotificationClick', () => {
  it('notificationclick opens the URL in the payload', async () => {
    const clients = fakeClients();
    const { event, waited } = fakeClickEvent({ url: `${ORIGIN}/due-doses?from=push` });

    handleNotificationClick(event, clients, ORIGIN);
    await Promise.all(waited);

    expect(event.notification.close).toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledWith('/due-doses?from=push');
  });

  it('tapping an Appointment Reminder opens the Appointment detail', async () => {
    // As queued by app.send_appointment_reminders() and shown by handlePush.
    const showNotification = vi.fn(async () => {});
    const push = fakePushEvent(
      declarative({
        title: 'Appointment tomorrow at 10:30',
        navigate: `${ORIGIN}/appointments/00000000-0000-4000-8000-000000000001`,
        tag: 'outbox-2',
      }),
    );
    handlePush(push, { showNotification });
    await Promise.all(push.waited);
    const [, options] = showNotification.mock.calls[0] as unknown as [string, { data: unknown }];

    const clients = fakeClients();
    const { event, waited } = fakeClickEvent(options.data);
    handleNotificationClick(event, clients, ORIGIN);
    await Promise.all(waited);

    expect(clients.openWindow).toHaveBeenCalledWith(
      '/appointments/00000000-0000-4000-8000-000000000001',
    );
  });

  it('closes the notification and opens an app path when no app window is open', async () => {
    const clients = fakeClients();
    const { event, waited } = fakeClickEvent({ url: '/reminders/1' });

    handleNotificationClick(event, clients, ORIGIN);
    await Promise.all(waited);

    expect(event.notification.close).toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledWith('/reminders/1');
  });

  it('focuses an open app window and navigates it to the url', async () => {
    const window = { focus: vi.fn(async () => window), navigate: vi.fn(async () => window) };
    const clients = fakeClients([window]);
    const { event, waited } = fakeClickEvent({ url: '/reminders/1' });

    handleNotificationClick(event, clients, ORIGIN);
    await Promise.all(waited);

    expect(window.navigate).toHaveBeenCalledWith('/reminders/1');
    expect(window.focus).toHaveBeenCalled();
    expect(clients.openWindow).not.toHaveBeenCalled();
  });

  it('opens the home screen for a missing or off-site url', async () => {
    for (const data of [
      undefined,
      { url: 'https://example.com/x' },
      { url: '//example.com' },
      { url: 'javascript:alert(1)' },
    ]) {
      const clients = fakeClients();
      const { event, waited } = fakeClickEvent(data);

      handleNotificationClick(event, clients, ORIGIN);
      await Promise.all(waited);

      expect(clients.openWindow).toHaveBeenCalledWith('/');
    }
  });
});

describe('registerHandlers', () => {
  it('wires push and notificationclick to the handlers', async () => {
    const listeners = new Map<string, (event: never) => void>();
    const scope = {
      addEventListener: (type: string, listener: (event: never) => void) =>
        void listeners.set(type, listener),
      registration: { showNotification: vi.fn(async () => {}) },
      location: { origin: ORIGIN },
      clients: fakeClients(),
    };

    registerHandlers(scope);

    expect([...listeners.keys()].sort()).toEqual(['notificationclick', 'push']);

    const push = fakePushEvent(declarative({ title: 'Medication A', navigate: `${ORIGIN}/` }));
    listeners.get('push')!(push as never);
    await Promise.all(push.waited);
    expect(scope.registration.showNotification).toHaveBeenCalled();

    const { event, waited } = fakeClickEvent({ url: '/reminders/1' });
    listeners.get('notificationclick')!(event as never);
    await Promise.all(waited);
    expect(scope.clients.openWindow).toHaveBeenCalledWith('/reminders/1');
  });
});

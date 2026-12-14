import { describe, expect, it, vi } from 'vitest';
import {
  enablePush,
  removeAllPush,
  removeThisDevicePush,
  type PushDeps,
  type PushManagerLike,
  type BrowserPushSubscription,
} from './push';

// Made-up 65-byte public key ("BA" + 'A'*84 → 0x04 followed by zeros).
const VAPID_PUBLIC_KEY = 'BA' + 'A'.repeat(85);

// The bytes VAPID_PUBLIC_KEY decodes to.
function currentKeyBytes(): ArrayBuffer {
  const bytes = new Uint8Array(65);
  bytes[0] = 0x04;
  return bytes.buffer;
}

function fakeSubscription(
  endpoint = 'https://push.example.com/device-a',
  applicationServerKey: ArrayBuffer | null = currentKeyBytes(),
): BrowserPushSubscription {
  return {
    endpoint,
    options: { applicationServerKey },
    toJSON: () => ({ endpoint, keys: { p256dh: 'p256dh-a', auth: 'auth-a' } }),
    unsubscribe: vi.fn(async () => true),
  };
}

function fakeDeps(overrides: Partial<PushDeps> = {}) {
  const rpc = vi.fn<PushDeps['rpc']>(async () => ({ error: null }));
  const existing: { current: BrowserPushSubscription | null } = { current: null };
  const deps: PushDeps = {
    vapidPublicKey: VAPID_PUBLIC_KEY,
    origin: 'https://app.example.com',
    label: 'iPhone',
    requestPermission: vi.fn(async () => 'granted' as const),
    getPushManager: async () => ({
      getSubscription: async () => existing.current,
      subscribe: vi.fn(async () => {
        existing.current = fakeSubscription();
        return existing.current;
      }),
    }),
    rpc,
    ...overrides,
  };
  return { deps, rpc, existing };
}

describe('enablePush', () => {
  it('asks for permission, subscribes with the VAPID key and saves the subscription', async () => {
    const pushManager = {
      getSubscription: async () => null,
      subscribe: vi.fn<PushManagerLike['subscribe']>(async () => fakeSubscription()),
    };
    const { deps, rpc } = fakeDeps({ getPushManager: async () => pushManager });

    await expect(enablePush(deps)).resolves.toBe('enabled');

    expect(deps.requestPermission).toHaveBeenCalled();
    const options = pushManager.subscribe.mock.calls[0]![0];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toHaveLength(65);
    expect(options.applicationServerKey[0]).toBe(0x04);
    expect(rpc).toHaveBeenCalledWith('save_push_subscription', {
      endpoint: 'https://push.example.com/device-a',
      p256dh: 'p256dh-a',
      auth: 'auth-a',
      app_origin: 'https://app.example.com',
      label: 'iPhone',
    });
  });

  it('keeps an existing subscription made with the current VAPID key', async () => {
    const existing = fakeSubscription();
    const pushManager = {
      getSubscription: async () => existing,
      subscribe: vi.fn<PushManagerLike['subscribe']>(),
    };
    const { deps, rpc } = fakeDeps({ getPushManager: async () => pushManager });

    await expect(enablePush(deps)).resolves.toBe('enabled');

    expect(existing.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('remove_push_subscription', expect.anything());
    expect(rpc).toHaveBeenCalledWith(
      'save_push_subscription',
      expect.objectContaining({ endpoint: 'https://push.example.com/device-a' }),
    );
  });

  it.each([
    ['a different VAPID key', new Uint8Array(65).fill(7).buffer],
    ['an unreadable VAPID key', null],
  ])('replaces an existing subscription made with %s', async (_, oldKey) => {
    const old = fakeSubscription('https://push.example.com/old', oldKey);
    const pushManager = {
      getSubscription: async () => old,
      subscribe: vi.fn<PushManagerLike['subscribe']>(async () =>
        fakeSubscription('https://push.example.com/new'),
      ),
    };
    const { deps, rpc } = fakeDeps({ getPushManager: async () => pushManager });

    await expect(enablePush(deps)).resolves.toBe('enabled');

    expect(rpc).toHaveBeenCalledWith('remove_push_subscription', {
      endpoint: 'https://push.example.com/old',
    });
    expect(old.unsubscribe).toHaveBeenCalled();
    const options = pushManager.subscribe.mock.calls[0]![0];
    expect(new Uint8Array(options.applicationServerKey)).toEqual(new Uint8Array(currentKeyBytes()));
    expect(rpc).toHaveBeenLastCalledWith(
      'save_push_subscription',
      expect.objectContaining({ endpoint: 'https://push.example.com/new' }),
    );
  });

  it('does nothing more when permission is denied', async () => {
    const { deps, rpc } = fakeDeps({ requestPermission: async () => 'denied' });

    await expect(enablePush(deps)).resolves.toBe('denied');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('throws when saving fails', async () => {
    const { deps } = fakeDeps({ rpc: async () => ({ error: new Error('no network') }) });

    await expect(enablePush(deps)).rejects.toThrow('no network');
  });
});

describe('removing subscriptions', () => {
  it("removeThisDevicePush deletes this device's row and its browser subscription", async () => {
    const { deps, rpc, existing } = fakeDeps();
    const subscription = fakeSubscription();
    existing.current = subscription;

    await removeThisDevicePush(deps);

    expect(rpc).toHaveBeenCalledWith('remove_push_subscription', {
      endpoint: 'https://push.example.com/device-a',
    });
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });

  it('removeThisDevicePush does nothing without a subscription', async () => {
    const { deps, rpc } = fakeDeps();

    await removeThisDevicePush(deps);

    expect(rpc).not.toHaveBeenCalled();
  });

  it('removeAllPush deletes every row', async () => {
    const { deps, rpc } = fakeDeps();

    await removeAllPush(deps);

    expect(rpc).toHaveBeenCalledWith('remove_all_push_subscriptions', undefined);
  });
});

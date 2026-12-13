// Web Push on this device (stack.md#push): subscribe from a user tap (iOS
// only asks for permission from a tap), and remove subscriptions on sign-out
// (privacy-security.md#sign-out). Subscriptions are saved through RPCs; the
// sender Edge Function pushes to every saved one.

export interface BrowserPushSubscription {
  endpoint: string;
  /** The VAPID public key it was made with; missing or null when the browser can't tell. */
  options?: { applicationServerKey: ArrayBuffer | null };
  toJSON(): { endpoint?: string; keys?: Record<string, string> };
  unsubscribe(): Promise<boolean>;
}

export interface PushManagerLike {
  getSubscription(): Promise<BrowserPushSubscription | null>;
  subscribe(options: {
    userVisibleOnly: true;
    applicationServerKey: Uint8Array<ArrayBuffer>;
  }): Promise<BrowserPushSubscription>;
}

type Rpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ error: { message: string } | null }>;

export interface PushDeps {
  /** VITE_VAPID_PUBLIC_KEY: base64url, the raw P-256 public point. */
  vapidPublicKey: string | undefined;
  /** This app's origin, for the notification's absolute `navigate` URL. */
  origin: string;
  /** A device label shown nowhere sensitive, e.g. "iPhone". */
  label: string | null;
  requestPermission(): Promise<NotificationPermission>;
  /** The service worker registration's pushManager; null when push isn't supported. */
  getPushManager(): Promise<PushManagerLike | null>;
  rpc: Rpc;
}

export type EnableResult = 'enabled' | 'denied' | 'unsupported';

function base64urlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sameBytes(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const bytes = new Uint8Array(a);
  return bytes.every((byte, i) => byte === b[i]);
}

async function call(rpc: Rpc, fn: string, args?: Record<string, unknown>): Promise<void> {
  const { error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
}

/** Enable notifications on this device. Call from a tap. */
export async function enablePush(deps: PushDeps): Promise<EnableResult> {
  if (!deps.vapidPublicKey) return 'unsupported';
  const pushManager = await deps.getPushManager();
  if (!pushManager) return 'unsupported';
  if ((await deps.requestPermission()) !== 'granted') return 'denied';

  const applicationServerKey = base64urlToBytes(deps.vapidPublicKey);
  let subscription = await pushManager.getSubscription();
  if (
    subscription &&
    !sameBytes(subscription.options?.applicationServerKey, applicationServerKey)
  ) {
    // Made with an old VAPID key (privacy-security.md#rotation-runbook): pushes
    // signed with the current key would fail, so replace it.
    await call(deps.rpc, 'remove_push_subscription', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('Push subscription has no keys');

  await call(deps.rpc, 'save_push_subscription', {
    endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    app_origin: deps.origin,
    label: deps.label,
  });
  return 'enabled';
}

/** Sign out: this device's row, then its browser subscription. */
export async function removeThisDevicePush(deps: PushDeps): Promise<void> {
  const subscription = await (await deps.getPushManager())?.getSubscription();
  if (!subscription) return;
  try {
    await call(deps.rpc, 'remove_push_subscription', { endpoint: subscription.endpoint });
  } finally {
    // Even if the row stays, a dropped subscription answers 410 and the
    // sender deletes the row.
    await subscription.unsubscribe();
  }
}

/** Sign out everywhere: every row of the owner's, and this browser's subscription. */
export async function removeAllPush(deps: PushDeps): Promise<void> {
  await call(deps.rpc, 'remove_all_push_subscriptions', undefined);
  await (await (await deps.getPushManager())?.getSubscription())?.unsubscribe();
}

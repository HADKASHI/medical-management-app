// Who last signed in on this device with TOTP, and when it last reached the
// server. It lets the signed-in screens stay open offline for 7 days, though
// the access token expires after an hour (privacy-security.md#offline-data).
// It opens screens only: the server still checks the real session.

export const OFFLINE_ACCESS_MS = 7 * 24 * 60 * 60 * 1000;

const KEY = 'medical-management-offline-access';

interface Access {
  ownerId: string;
  connectedAt: number;
}

type AccessStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let storage: AccessStorage | undefined = globalThis.localStorage;

/** For tests. */
export function setAccessStorage(next: AccessStorage): void {
  storage = next;
}

function read(): Access | null {
  try {
    const access = JSON.parse(storage?.getItem(KEY) ?? 'null') as Access | null;
    return typeof access?.ownerId === 'string' && typeof access.connectedAt === 'number'
      ? access
      : null;
  } catch {
    return null;
  }
}

/** Signed in with TOTP. Keeps the last connection of the same owner. */
export function rememberAccess(ownerId: string, now = Date.now()): void {
  if (read()?.ownerId === ownerId) return;
  storage?.setItem(KEY, JSON.stringify({ ownerId, connectedAt: now } satisfies Access));
}

/** The server just answered. */
export function recordConnection(now = Date.now()): void {
  const access = read();
  if (access) storage?.setItem(KEY, JSON.stringify({ ...access, connectedAt: now }));
}

/** Signed out, here or from another device. */
export function forgetAccess(): void {
  storage?.removeItem(KEY);
}

export function rememberedOwner(): string | null {
  return read()?.ownerId ?? null;
}

export function hasOfflineAccess(now = Date.now()): boolean {
  const access = read();
  return access !== null && now - access.connectedAt <= OFFLINE_ACCESS_MS;
}

import { beforeEach, describe, expect, it } from 'vitest';
import {
  forgetAccess,
  hasOfflineAccess,
  recordConnection,
  rememberAccess,
  rememberedOwner,
  setAccessStorage,
} from './offlineAccess';

const DAY = 24 * 60 * 60 * 1000;
const start = new Date('2026-01-05T06:00:00Z').getTime();

beforeEach(() => {
  const values = new Map<string, string>();
  setAccessStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  });
});

describe('offline access', () => {
  it('is given for 7 days after the last connection', () => {
    rememberAccess('owner', start);

    expect(hasOfflineAccess(start + 7 * DAY)).toBe(true);
    expect(hasOfflineAccess(start + 7 * DAY + 1)).toBe(false);
  });

  it('starts again with every connection, not by just opening the app', () => {
    rememberAccess('owner', start);
    rememberAccess('owner', start + 5 * DAY); // opened with a saved session
    expect(hasOfflineAccess(start + 8 * DAY)).toBe(false);

    recordConnection(start + 5 * DAY);
    expect(hasOfflineAccess(start + 8 * DAY)).toBe(true);
  });

  it('is never given before signing in or after signing out', () => {
    recordConnection(start);
    expect(hasOfflineAccess(start)).toBe(false);

    rememberAccess('owner', start);
    expect(rememberedOwner()).toBe('owner');
    forgetAccess();
    expect(hasOfflineAccess(start)).toBe(false);
    expect(rememberedOwner()).toBeNull();
  });

  it('starts over for another account', () => {
    rememberAccess('owner', start);
    rememberAccess('someone-else', start + 5 * DAY);

    expect(rememberedOwner()).toBe('someone-else');
    expect(hasOfflineAccess(start + 8 * DAY)).toBe(true);
  });
});

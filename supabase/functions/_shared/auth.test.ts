import { describe, expect, it } from 'vitest';
import { isAuthorizedCaller, serviceKey } from './auth';

describe('isAuthorizedCaller', () => {
  const token = 'example-send-outbox-token';

  it('accepts the shared token as a Bearer header', () => {
    expect(isAuthorizedCaller(`Bearer ${token}`, token)).toBe(true);
  });

  it('rejects a missing, wrong or differently formatted header', () => {
    expect(isAuthorizedCaller(null, token)).toBe(false);
    expect(isAuthorizedCaller('Bearer wrong-token', token)).toBe(false);
    expect(isAuthorizedCaller(token, token)).toBe(false);
    expect(isAuthorizedCaller(`Bearer ${token}x`, token)).toBe(false);
  });

  it('rejects everything when no token is configured', () => {
    expect(isAuthorizedCaller('Bearer ', '')).toBe(false);
    expect(isAuthorizedCaller('Bearer undefined', undefined)).toBe(false);
  });
});

describe('serviceKey', () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];

  it('uses the default secret key from SUPABASE_SECRET_KEYS', () => {
    const get = env({
      SUPABASE_SECRET_KEYS: JSON.stringify({
        default: 'sb_secret_example',
        other: 'sb_secret_other',
      }),
      SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role',
    });
    expect(serviceKey(get)).toBe('sb_secret_example');
  });

  it('falls back to the legacy service role key while no secret key exists', () => {
    expect(serviceKey(env({ SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role' }))).toBe(
      'legacy-service-role',
    );
    expect(
      serviceKey(
        env({ SUPABASE_SECRET_KEYS: '{}', SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role' }),
      ),
    ).toBe('legacy-service-role');
  });

  it('throws without naming any value when neither is set', () => {
    expect(() => serviceKey(env({}))).toThrow('no Supabase secret key is set');
  });
});

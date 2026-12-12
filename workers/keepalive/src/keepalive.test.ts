import { describe, expect, it } from 'vitest';
import { runKeepalive, type KeepaliveEnv } from './keepalive';

const env: KeepaliveEnv = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
  RESEND_API_KEY: 'test-resend-key',
  ALERT_EMAIL: 'user@example.com',
};

type Call = { url: string; init: RequestInit | undefined };

// A fake fetch: answers the heartbeat RPC with the scripted response and
// records every call, including the Resend email.
function fakeFetch(heartbeat: () => Response) {
  const calls: Call[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('/rest/v1/rpc/heartbeat_age_seconds')) return heartbeat();
    if (url === 'https://api.resend.com/emails') return Response.json({ id: 'email-1' });
    return new Response('not found', { status: 404 });
  };
  const emails = () =>
    calls
      .filter((c) => c.url === 'https://api.resend.com/emails')
      .map((c) => JSON.parse(String(c.init?.body)) as Record<string, unknown>);
  return { fetch, calls, emails };
}

describe('keepalive Worker', () => {
  it('reports ok and sends nothing when the heartbeat is fresh', async () => {
    const fake = fakeFetch(() => Response.json(45));

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'ok', ageSeconds: 45 });
    expect(fake.emails()).toEqual([]);
  });

  it('queries the heartbeat RPC with the publishable key on apikey only', async () => {
    const fake = fakeFetch(() => Response.json(45));

    await runKeepalive(env, fake.fetch);

    const rpc = fake.calls[0]!;
    expect(rpc.url).toBe('https://example.supabase.co/rest/v1/rpc/heartbeat_age_seconds');
    expect(rpc.init?.method).toBe('POST');
    const headers = new Headers(rpc.init?.headers);
    expect(headers.get('apikey')).toBe('test-anon-key');
    // A publishable key isn't a JWT, so it never goes on Authorization: Bearer.
    expect(headers.get('authorization')).toBeNull();
  });

  it('reports stale and emails the owner when the heartbeat is older than the limit', async () => {
    const fake = fakeFetch(() => Response.json(601));

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'stale', ageSeconds: 601 });
    expect(fake.emails()).toEqual([
      expect.objectContaining({
        from: 'onboarding@resend.dev',
        to: ['user@example.com'],
        subject: expect.stringContaining('stale'),
      }),
    ]);
  });

  it('accepts a heartbeat exactly at the limit', async () => {
    const fake = fakeFetch(() => Response.json(600));

    expect(await runKeepalive(env, fake.fetch)).toEqual({ status: 'ok', ageSeconds: 600 });
  });

  it('reports stale when the per-minute job never wrote a heartbeat', async () => {
    const fake = fakeFetch(() => Response.json(null));

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'stale', ageSeconds: null });
    expect(fake.emails()).toHaveLength(1);
  });

  it('reports an error and emails the owner when the query fails', async () => {
    const fake = fakeFetch(() => new Response('{"message":"paused"}', { status: 503 }));

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'error', error: 'heartbeat query failed (503)' });
    expect(fake.emails()).toEqual([
      expect.objectContaining({ subject: expect.stringContaining('failed') }),
    ]);
  });

  it('reports an error when the query cannot reach Supabase at all', async () => {
    const fake = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'error', error: 'network error' });
    expect(fake.emails()).toHaveLength(1);
  });

  it('keeps the alert free of the Supabase URL and keys', async () => {
    const fake = fakeFetch(() => new Response('', { status: 500 }));

    await runKeepalive(env, fake.fetch);

    const body = JSON.stringify(fake.emails());
    expect(body).not.toContain('example.supabase.co');
    expect(body).not.toContain('test-anon-key');
  });

  it("keeps a thrown error's text, which may hold a URL, out of the alert and result", async () => {
    const fake = fakeFetch(() => {
      throw new TypeError(
        'fetch failed: connect ECONNREFUSED https://example.supabase.co/rest/v1/rpc/heartbeat_age_seconds',
      );
    });

    const result = await runKeepalive(env, fake.fetch);

    expect(JSON.stringify(result)).not.toContain('example.supabase.co');
    expect(JSON.stringify(fake.emails())).not.toContain('example.supabase.co');
    expect(JSON.stringify(fake.emails())).not.toContain('ECONNREFUSED');
  });

  it('reports a fixed message when the heartbeat response is not JSON', async () => {
    const fake = fakeFetch(() => new Response('<html>https://example.supabase.co</html>'));

    const result = await runKeepalive(env, fake.fetch);

    expect(result).toEqual({ status: 'error', error: 'heartbeat response unreadable' });
    expect(JSON.stringify(fake.emails())).not.toContain('example.supabase.co');
  });

  it('skips the email when no Resend key is set, still reporting the failure', async () => {
    const fake = fakeFetch(() => Response.json(3600));

    const result = await runKeepalive({ ...env, RESEND_API_KEY: undefined }, fake.fetch);

    expect(result.status).toBe('stale');
    expect(fake.emails()).toEqual([]);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('keepalive Worker cron entry point', () => {
  it('completes when the heartbeat is fresh', async () => {
    vi.stubGlobal('fetch', async () => Response.json(30));

    await expect(worker.scheduled({}, env)).resolves.toBeUndefined();
  });

  it('fails the run, so Cloudflare shows it, when the heartbeat is stale', async () => {
    vi.stubGlobal('fetch', async () => Response.json(3600));

    await expect(worker.scheduled({}, env)).rejects.toThrow('Heartbeat is stale');
  });

  it('fails the run when the query errors', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));

    await expect(worker.scheduled({}, env)).rejects.toThrow('HTTP 500');
  });
});

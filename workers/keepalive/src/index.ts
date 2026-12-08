// Cloudflare Worker entry point: an hourly Cron Trigger (see wrangler.toml).
// A failed check throws, so the run shows as failed in Cloudflare even before
// (or without) the Resend alert.
import { runKeepalive, type KeepaliveEnv } from './keepalive';

export default {
  async scheduled(_controller: unknown, env: KeepaliveEnv): Promise<void> {
    const result = await runKeepalive(env, (input, init) => fetch(input, init));
    if (result.status === 'error') throw new Error(result.error);
    if (result.status === 'stale') {
      throw new Error(`Heartbeat is stale (age: ${result.ageSeconds ?? 'none'} s)`);
    }
    console.log(`keepalive: ok, heartbeat ${result.ageSeconds} s old`);
  },
};

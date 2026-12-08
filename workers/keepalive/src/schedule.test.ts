import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Supabase pauses a Free project that gets too few user requests to the
// database over a week ("typically a few ... each day"); pg_cron inside the
// database may not count. The Worker's REST call is that outside traffic, and
// its cadence also bounds how long reminders can be down unnoticed (ADR 0003).
describe('keepalive Worker schedule', () => {
  it('runs every hour', () => {
    const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    const crons = toml.match(/^crons\s*=\s*\[(.*)\]/m)?.[1];

    expect(crons?.trim()).toBe('"0 * * * *"');
  });
});

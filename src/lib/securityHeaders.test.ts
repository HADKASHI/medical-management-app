import { describe, expect, it } from 'vitest';
import { headersFile } from './securityHeaders';

describe('headersFile (Cloudflare _headers for the frontend)', () => {
  const file = headersFile('https://abcdefgh.supabase.co');

  it('applies the headers to every path', () => {
    expect(file.split('\n')[0]).toBe('/*');
  });

  it('sets the CSP from the spec, allowing the Supabase project over https and wss', () => {
    expect(file).toContain(
      "  Content-Security-Policy: default-src 'self'; script-src 'self'; " +
        "connect-src 'self' https://abcdefgh.supabase.co wss://abcdefgh.supabase.co; " +
        "img-src 'self' data:; frame-ancestors 'none'\n",
    );
  });

  it('sets Referrer-Policy and nosniff', () => {
    expect(file).toContain('  Referrer-Policy: no-referrer\n');
    expect(file).toContain('  X-Content-Type-Options: nosniff\n');
  });

  it('uses only the origin of the Supabase URL', () => {
    expect(headersFile('https://abcdefgh.supabase.co/')).toContain(
      "connect-src 'self' https://abcdefgh.supabase.co wss://abcdefgh.supabase.co;",
    );
  });

  it('maps a local http Supabase URL to ws', () => {
    expect(headersFile('http://127.0.0.1:54321')).toContain(
      "connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321;",
    );
  });
});

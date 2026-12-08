// The frontend's response headers (privacy-security.md#frontend), written as a
// Cloudflare static-assets `_headers` file at build time. The CSP needs the
// Supabase project URL, which is only known from the build env.

export function headersFile(supabaseUrl: string): string {
  const api = new URL(supabaseUrl).origin;
  const realtime = api.replace(/^http/, 'ws');
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    `connect-src 'self' ${api} ${realtime}`,
    "img-src 'self' data:",
    "frame-ancestors 'none'",
  ].join('; ');

  return [
    '/*',
    `  Content-Security-Policy: ${csp}`,
    '  Referrer-Policy: no-referrer',
    '  X-Content-Type-Options: nosniff',
    '',
  ].join('\n');
}

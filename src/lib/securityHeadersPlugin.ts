import type { Plugin } from 'vite';
import { headersFile } from './securityHeaders';

// Writes dist/_headers (CSP, Referrer-Policy, nosniff) for Cloudflare's static
// assets, with the Supabase URL from the build env. A production build without
// the URL fails rather than ship without a CSP; other modes only warn.
export function securityHeaders(supabaseUrl: string | undefined, mode: string): Plugin {
  return {
    name: 'security-headers',
    apply: 'build',
    generateBundle() {
      if (!supabaseUrl) {
        const message = 'VITE_SUPABASE_URL is not set: no _headers file (and no CSP) written';
        if (mode === 'production') this.error(message);
        this.warn(message);
        return;
      }
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(supabaseUrl) });
    },
  };
}

import { describe, expect, it, vi } from 'vitest';
import { securityHeaders } from './securityHeadersPlugin';

// Runs the plugin's bundle hook with a stand-in for Rollup's plugin context.
function build(supabaseUrl: string | undefined, mode: string) {
  const context = {
    warn: vi.fn(),
    error: vi.fn((message: string) => {
      throw new Error(message);
    }),
    emitFile: vi.fn(),
  };
  const hook = securityHeaders(supabaseUrl, mode).generateBundle as unknown as (
    this: typeof context,
  ) => void;
  const run = () => hook.call(context);
  return { context, run };
}

describe('securityHeaders (Vite plugin writing dist/_headers)', () => {
  it('writes the _headers file with the CSP when the Supabase URL is set', () => {
    const { context, run } = build('https://example.supabase.co', 'production');

    run();

    expect(context.emitFile).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'asset',
        fileName: '_headers',
        source: expect.stringContaining('connect-src'),
      }),
    );
  });

  it('fails a production build when the Supabase URL is not set', () => {
    const { context, run } = build(undefined, 'production');

    expect(run).toThrow('VITE_SUPABASE_URL');
    expect(context.emitFile).not.toHaveBeenCalled();
  });

  it('only warns outside production', () => {
    for (const mode of ['development', 'test']) {
      const { context, run } = build(undefined, mode);

      expect(run).not.toThrow();
      expect(context.warn).toHaveBeenCalledWith(expect.stringContaining('VITE_SUPABASE_URL'));
      expect(context.emitFile).not.toHaveBeenCalled();
    }
  });
});

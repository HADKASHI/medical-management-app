import { describe, expect, it } from 'vitest';
import { toSendResult } from './sendAnswer';

describe('what the server said about an Answer', () => {
  it('is done when the server handled it', () => {
    expect(toSendResult({ data: { outcome: 'saved' }, error: null })).toEqual({
      kind: 'done',
      result: { outcome: 'saved' },
    });
  });

  it('is to be tried again when the Dose is not due yet by the server clock', () => {
    expect(toSendResult({ data: { outcome: 'not_due' }, error: null })).toEqual({ kind: 'retry' });
  });

  it('is no connection when the request never got an answer', () => {
    const error = { code: '', message: 'TypeError: Failed to fetch' };
    expect(toSendResult({ data: null, error })).toEqual({ kind: 'no-connection' });
  });

  it('is to be tried again after a server error or an expired login', () => {
    for (const code of ['42501', 'PGRST301', '57014', '08006']) {
      expect(toSendResult({ data: null, error: { code, message: 'x' } })).toEqual({
        kind: 'retry',
      });
    }
  });

  it('is refused when the database says the Answer itself is wrong', () => {
    expect(toSendResult({ data: null, error: { code: '22023', message: 'x' } })).toEqual({
      kind: 'done',
      result: { outcome: 'refused', reason: 'invalid' },
    });
  });
});

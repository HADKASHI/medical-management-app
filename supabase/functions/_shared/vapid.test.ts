import { describe, expect, it } from 'vitest';
import { vapidJwks } from './vapid';

const toBase64url = (bytes: ArrayBuffer | Uint8Array) =>
  Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url');

// A throwaway pair generated per run, in the web-push secret format; never a real key.
async function throwawayVapidPair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: toBase64url(raw), privateKey: jwk.d!, pair };
}

describe('vapidJwks', () => {
  it('turns web-push format keys into a JWK pair that signs and verifies', async () => {
    const keys = await throwawayVapidPair();
    const jwks = vapidJwks(keys.publicKey, keys.privateKey);

    const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
    const privateKey = await crypto.subtle.importKey('jwk', jwks.privateKey, algorithm, false, [
      'sign',
    ]);
    const publicKey = await crypto.subtle.importKey('jwk', jwks.publicKey, algorithm, false, [
      'verify',
    ]);
    const data = new TextEncoder().encode('example');
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      data,
    );

    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        keys.pair.publicKey,
        signature,
        data,
      ),
    ).toBe(true);
    expect(
      await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signature, data),
    ).toBe(true);
  });

  it('rejects keys in the wrong format', () => {
    expect(() => vapidJwks('AAAA', 'AAAA')).toThrow(/VAPID_PUBLIC_KEY/);
  });
});

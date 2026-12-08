// VAPID keys arrive as Edge Function secrets in the standard web-push format
// (#33): base64url, the raw uncompressed P-256 public point (65 bytes) and the
// raw private scalar (32 bytes). @negrel/webpush imports them as JWK.
// Runtime-neutral: no Deno.* or npm:/jsr: imports.

/** A P-256 JWK; structurally a Web Crypto JsonWebKey. */
export interface EcJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
  d?: string;
  ext: boolean;
  key_ops: string[];
}

export interface VapidJwks {
  publicKey: EcJwk;
  privateKey: EcJwk;
}

function base64urlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function bytesToBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Converts web-push format VAPID keys into the JWK pair @negrel/webpush imports. */
export function vapidJwks(publicKey: string, privateKey: string): VapidJwks {
  const point = base64urlToBytes(publicKey);
  const scalar = base64urlToBytes(privateKey);
  if (point.length !== 65 || point[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY must be a base64url uncompressed P-256 point');
  }
  if (scalar.length !== 32) {
    throw new Error('VAPID_PRIVATE_KEY must be a base64url 32-byte P-256 scalar');
  }
  const x = bytesToBase64url(point.slice(1, 33));
  const y = bytesToBase64url(point.slice(33, 65));
  const base = { kty: 'EC', crv: 'P-256', x, y, ext: true } as const;
  return {
    publicKey: { ...base, key_ops: ['verify'] },
    privateKey: { ...base, d: bytesToBase64url(scalar), key_ops: ['sign'] },
  };
}

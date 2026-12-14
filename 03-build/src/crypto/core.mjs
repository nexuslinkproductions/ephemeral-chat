// Ephemeral Chat v3 crypto core. WebCrypto only, zero dependencies.
// Runs in the browser and in Node 18+ (globalThis.crypto.subtle).

export const TE = new TextEncoder();
export const TD = new TextDecoder();
export const Z32 = new Uint8Array(32);

export function concat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// base64url without padding.
export function b64u(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// base64url decode, tolerant of missing padding.
export function ub64u(text) {
  const s = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

export async function sha256Hex(bytes) {
  const d = await sha256(bytes);
  let out = '';
  for (const b of d) out += b.toString(16).padStart(2, '0');
  return out;
}

export async function hkdf(ikm, salt, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8);
  return new Uint8Array(bits);
}

// Derive a 256-bit AES-GCM key from arbitrary keying material.
export async function hkdfKey(ikm, salt, info) {
  const raw = await hkdf(ikm, salt, info, 32);
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  raw.fill(0);
  return key;
}

export async function importAesKey(rawBytes) {
  return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function hmac(keyBytes, data) {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// Generate an ephemeral or static key pair. suite is 'X25519' or 'P-256'.
export async function genKeyPair(suite) {
  const alg = suite === 'X25519' ? { name: 'X25519' } : { name: 'ECDH', namedCurve: 'P-256' };
  const kp = await crypto.subtle.generateKey(alg, false, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { priv: kp.privateKey, pub };
}

// Pick the strongest suite this browser supports.
export async function pickSuite() {
  try {
    await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']);
    return 'X25519';
  } catch (_) {
    return 'P-256';
  }
}

export async function deriveShared(priv, pubBytes, suite) {
  const alg = suite === 'X25519' ? { name: 'X25519' } : { name: 'ECDH', namedCurve: 'P-256' };
  const pub = await crypto.subtle.importKey('raw', pubBytes, alg, false, []);
  const bits = await crypto.subtle.deriveBits(
    suite === 'X25519' ? { name: 'X25519', public: pub } : { name: 'ECDH', public: pub },
    priv,
    256
  );
  return new Uint8Array(bits);
}

export async function aesSeal(key, plain, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad || new Uint8Array(0) },
    key,
    plain
  ));
  return { iv, ct };
}

export async function aesOpen(key, iv, ct, aad) {
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: aad || new Uint8Array(0) },
    key,
    ct
  ));
}

// Room key material from a 6 character room code (Crockford-ish alphabet).
// slot is the public relay pointer, wrapKey/wrapBytes are the decryption secret.
export async function roomKeymat(code) {
  const clean = String(code).toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, '');
  if (clean.length !== 6) throw new Error('Room code must be 6 characters, like K7M-2QD');
  const slot = await sha256Hex(TE.encode('eph-v3-slot|' + clean));
  const wrapBytes = await hkdf(TE.encode(clean), Z32, TE.encode('eph-v3-wrap'), 32);
  const wrapKey = await importAesKey(wrapBytes);
  return { clean, slot, wrapKey, wrapBytes };
}

// One-shot room token: 32 random bytes, hex encoded, for burn/replace auth.
export function newRoomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  let out = '';
  for (const x of b) out += x.toString(16).padStart(2, '0');
  return out;
}

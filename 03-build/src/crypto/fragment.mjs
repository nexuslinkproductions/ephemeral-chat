// Invite fragments carried in the URL hash, so the decryption secret never
// reaches the HTTP server. Two shapes:
//   #k=<wrapKeyB64>.<sealedEnvelopeB64>     direct, fully self contained
//   #slot=<slotHex>.<wrapKeyB64>            relay pointer plus secret
import { TE, TD, b64u, ub64u, aesSeal, aesOpen, importAesKey } from './core.mjs';

// Seal an envelope object with a raw 32 byte wrap key. Returns base64url of
// iv(12) || ciphertext, so one string carries both.
export async function sealEnvelope(wrapBytes, envelope) {
  const key = await importAesKey(wrapBytes);
  const plain = TE.encode(JSON.stringify(envelope));
  const { iv, ct } = await aesSeal(key, plain);
  const packed = new Uint8Array(iv.length + ct.length);
  packed.set(iv, 0);
  packed.set(ct, iv.length);
  return b64u(packed);
}

export async function openEnvelope(wrapBytes, sealedB64) {
  const key = await importAesKey(wrapBytes);
  const packed = ub64u(sealedB64);
  if (packed.length < 13) throw new Error('Damaged invite fragment');
  const iv = packed.subarray(0, 12);
  const ct = packed.subarray(12);
  const plain = await aesOpen(key, iv, ct);
  const env = JSON.parse(TD.decode(plain));
  if (!env || env.v !== 3) throw new Error('This invite is from a different app version');
  return env;
}

// Build the direct invite fragment body (no leading hash).
export function buildKeyFragment(wrapBytes, sealedB64) {
  return 'k=' + b64u(wrapBytes) + '.' + sealedB64;
}

// Parse "#k=..." or "k=..." from a hash string. Returns null if not a key fragment.
export function parseKeyFragment(hash) {
  const s = String(hash || '').replace(/^#/, '');
  if (!s.startsWith('k=')) return null;
  const body = s.slice(2);
  const dot = body.indexOf('.');
  if (dot < 0) return null;
  const wrapB64 = body.slice(0, dot);
  const sealedB64 = body.slice(dot + 1);
  if (!wrapB64 || !sealedB64) return null;
  let wrapBytes;
  try {
    wrapBytes = ub64u(wrapB64);
  } catch (_) {
    return null;
  }
  if (wrapBytes.length !== 32) return null;
  return { wrapBytes, sealedB64 };
}

// Build a relay slot fragment body: slot plus the wrap secret.
export function buildSlotFragment(slotHex, wrapBytes) {
  return 'slot=' + slotHex + '.' + b64u(wrapBytes);
}

export function parseSlotFragment(hash) {
  const s = String(hash || '').replace(/^#/, '');
  if (!s.startsWith('slot=')) return null;
  const body = s.slice(5);
  const dot = body.indexOf('.');
  if (dot < 0) return null;
  const slot = body.slice(0, dot);
  const wrapB64 = body.slice(dot + 1);
  if (!/^[0-9a-f]{64}$/.test(slot) || !wrapB64) return null;
  let wrapBytes;
  try {
    wrapBytes = ub64u(wrapB64);
  } catch (_) {
    return null;
  }
  if (wrapBytes.length !== 32) return null;
  return { slot, wrapBytes };
}

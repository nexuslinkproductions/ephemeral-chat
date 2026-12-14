// Relay transport. Talks to the hardened vps-signal server over plain fetch.
// The relay only ever sees { v:1, iv, ct } ciphertext plus the opaque slot.
import { TE, TD, b64u, ub64u, importAesKey } from '../crypto/core.mjs';

function normBase(url) {
  let u = String(url || '').trim();
  if (!u) throw new Error('Enter a signal server URL first');
  u = u.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
  return u;
}

// Seal plaintext with a raw wrap key into the relay envelope shape.
export async function sealRelay(wrapBytes, plaintext) {
  const key = await importAesKey(wrapBytes);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, TE.encode(plaintext)));
  return JSON.stringify({ v: 1, iv: b64u(iv), ct: b64u(ct) });
}

export async function openRelay(wrapBytes, bodyText) {
  const o = JSON.parse(bodyText);
  const key = await importAesKey(wrapBytes);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64u(o.iv) }, key, ub64u(o.ct));
  return TD.decode(pt);
}

// Publish the sealed offer. Returns the server issued burn token.
export async function putOffer(url, slot, wrapBytes, plaintext) {
  const body = await sealRelay(wrapBytes, plaintext);
  const res = await fetch(normBase(url) + '/room/' + slot + '/offer', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body
  });
  if (!res.ok) throw new Error('Signal server said ' + res.status);
  const j = await res.json().catch(() => ({}));
  return j.token || '';
}

// Fetch and open the sealed offer.
export async function getOffer(url, slot, wrapBytes) {
  const res = await fetch(normBase(url) + '/room/' + slot + '/offer');
  if (!res.ok) throw new Error(res.status === 404 ? 'No invite in that room yet' : 'Signal server said ' + res.status);
  return openRelay(wrapBytes, await res.text());
}

// Publish the sealed answer. Returns the server issued burn token.
export async function putAnswer(url, slot, wrapBytes, plaintext) {
  const body = await sealRelay(wrapBytes, plaintext);
  const res = await fetch(normBase(url) + '/room/' + slot + '/answer', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body
  });
  if (!res.ok) throw new Error('Could not post the reply: ' + res.status);
  const j = await res.json().catch(() => ({}));
  return j.token || '';
}

// One shot pickup of the sealed answer. Returns null when not ready yet.
export async function getAnswer(url, slot, wrapBytes) {
  const res = await fetch(normBase(url) + '/room/' + slot + '/answer');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error('Signal server said ' + res.status);
  return openRelay(wrapBytes, await res.text());
}

// Burn a room with a creator or peer token. Constant time checked server side.
export async function burnRoom(url, slot, token) {
  const res = await fetch(normBase(url) + '/room/' + slot, {
    method: 'DELETE',
    headers: { 'X-Room-Token': token }
  });
  if (!res.ok) throw new Error('Burn rejected: ' + res.status);
  return true;
}

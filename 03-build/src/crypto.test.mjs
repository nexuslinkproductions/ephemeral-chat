// Unit tests for the v3 crypto core: E2EE round trip, fragment invariants,
// SAS determinism and room key material. Run with: node --test crypto.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TE, TD, Z32, concat, b64u, ub64u, sha256, hkdf, hkdfKey, genKeyPair,
  deriveShared, roomKeymat, hmac, aesSeal, aesOpen
} from './crypto/core.mjs';
import { sasFrom, groupSas } from './crypto/sas.mjs';
import {
  sealEnvelope, openEnvelope, buildKeyFragment, parseKeyFragment,
  buildSlotFragment, parseSlotFragment
} from './crypto/fragment.mjs';

test('base64url round trips arbitrary bytes', () => {
  for (const len of [0, 1, 12, 32, 255, 1024]) {
    const b = new Uint8Array(len);
    for (let i = 0; i < len; i++) b[i] = (i * 37 + 11) & 0xff;
    const s = b64u(b);
    assert.equal(s.includes('+'), false, 'no plus');
    assert.equal(s.includes('/'), false, 'no slash');
    assert.equal(s.includes('='), false, 'no padding');
    assert.deepEqual(ub64u(s), b, 'round trip len ' + len);
  }
});

test('ECDH shared secrets agree across both sides', async () => {
  const suite = 'X25519';
  const aEph = await genKeyPair(suite);
  const aStat = await genKeyPair(suite);
  const bEph = await genKeyPair(suite);
  const bStat = await genKeyPair(suite);
  // Offerer (a) derives against the joiner pubs it received (bEph, bStat).
  const aD = [
    await deriveShared(aEph.priv, bEph.pub, suite),
    await deriveShared(aEph.priv, bStat.pub, suite),
    await deriveShared(aStat.priv, bEph.pub, suite)
  ];
  // Joiner (b) derives against the offerer pubs it received (aEph, aStat).
  const bD = [
    await deriveShared(bEph.priv, aEph.pub, suite),
    await deriveShared(bStat.priv, aEph.pub, suite),
    await deriveShared(bEph.priv, aStat.pub, suite)
  ];
  assert.deepEqual(aD[0], bD[0], 'eph-eph matches');
  assert.deepEqual(aD[1], bD[1], 'eph-stat matches');
  assert.deepEqual(aD[2], bD[2], 'stat-eph matches');
});

test('AES-GCM seal and open round trip with AAD', async () => {
  const key = await hkdfKey(TE.encode('ikm'), Z32, TE.encode('info'), 32);
  const plain = TE.encode('the quick brown fox jumps over the lazy dog');
  const aad = TE.encode('bound-context');
  const { iv, ct } = await aesSeal(key, plain, aad);
  const out = await aesOpen(key, iv, ct, aad);
  assert.equal(TD.decode(out), 'the quick brown fox jumps over the lazy dog');
  // wrong AAD must fail
  await assert.rejects(() => aesOpen(key, iv, ct, TE.encode('other')));
});

test('ratchet style frame sealing decrypts to the same plaintext', async () => {
  // Sender and receiver share one chain key; each step derives a message key.
  let ck = await hkdf(TE.encode('seed'), Z32, TE.encode('o2j'), 32);
  const mkSend = await hmac(ck, Uint8Array.of(1));
  const mkRecv = await hmac(ck, Uint8Array.of(1));
  assert.deepEqual(mkSend, mkRecv, 'both sides derive the same message key');
  const key = await hkdfKey(mkSend, Z32, TE.encode('eph-v3-aead'));
  const plain = TE.encode(JSON.stringify({ t: 'msg', text: 'hello' }));
  const iv = new Uint8Array(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
  assert.equal(TD.decode(out), '{"t":"msg","text":"hello"}');
});

test('SAS is deterministic, 60 digits, and order sensitive', async () => {
  const th = await sha256(TE.encode('transcript-bytes'));
  const a = await sasFrom(th);
  const b = await sasFrom(th);
  assert.equal(a, b, 'deterministic');
  assert.equal(a.length, 60, '60 digits');
  assert.match(a, /^[0-9]{60}$/);
  const groups = groupSas(a);
  assert.equal(groups.length, 12);
  assert.equal(groups.every((g) => g.length === 5), true);
  const th2 = await sha256(TE.encode('different'));
  const c = await sasFrom(th2);
  assert.notEqual(a, c, 'different transcript gives different number');
});

test('roomKeymat is deterministic and slot is 64 hex chars', async () => {
  const m1 = await roomKeymat('K7M-2QD');
  const m2 = await roomKeymat('k7m2qd');
  assert.equal(m1.clean, 'K7M2QD');
  assert.equal(m1.slot, m2.slot, 'slot stable across case and dash');
  assert.match(m1.slot, /^[0-9a-f]{64}$/);
  assert.equal(m1.wrapBytes.length, 32);
  const other = await roomKeymat('AAAAAA');
  assert.notEqual(m1.slot, other.slot);
});

test('fragment seal and open round trip', async () => {
  const wrap = crypto.getRandomValues(new Uint8Array(32));
  const env = { v: 3, sid: 'abc123', sdp: 'v=0\r\no=x\r\n', eph: b64u(new Uint8Array(32)), stat: b64u(new Uint8Array(32)), suite: 'X25519' };
  const sealed = await sealEnvelope(wrap, env);
  const opened = await openEnvelope(wrap, sealed);
  assert.deepEqual(opened, env);
  // wrong key fails
  const wrong = crypto.getRandomValues(new Uint8Array(32));
  await assert.rejects(() => openEnvelope(wrong, sealed));
});

test('key fragment encode and parse are inverse', () => {
  const wrap = crypto.getRandomValues(new Uint8Array(32));
  const sealed = 'SEALED_b64';
  const frag = buildKeyFragment(wrap, sealed);
  assert.ok(frag.startsWith('k='));
  const parsed = parseKeyFragment('#' + frag);
  assert.deepEqual(parsed.wrapBytes, wrap);
  assert.equal(parsed.sealedB64, sealed);
  assert.equal(parseKeyFragment('#slot=deadbeef'), null, 'not a key fragment');
  assert.equal(parseKeyFragment(''), null);
});

test('slot fragment encode and parse are inverse', () => {
  const slot = 'a'.repeat(64);
  const wrap = crypto.getRandomValues(new Uint8Array(32));
  const frag = buildSlotFragment(slot, wrap);
  assert.ok(frag.startsWith('slot='));
  const parsed = parseSlotFragment('#' + frag);
  assert.equal(parsed.slot, slot);
  assert.deepEqual(parsed.wrapBytes, wrap);
  assert.equal(parseSlotFragment('#slot=short.wrap'), null, 'bad slot length rejected');
});

test('hkdf derives stable keys and importAesKey works', async () => {
  const k1 = await hkdf(TE.encode('ikm'), Z32, TE.encode('info'), 32);
  const k2 = await hkdf(TE.encode('ikm'), Z32, TE.encode('info'), 32);
  assert.deepEqual(k1, k2);
  assert.equal(k1.length, 32);
  const key = await hkdfKey(TE.encode('ikm'), Z32, TE.encode('info'), 32);
  assert.equal(key.algorithm.name, 'AES-GCM');
});

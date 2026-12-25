/* Pure JS BigInt P-256 SPAKE2+ matching 03-build/relay-rs/src/spake2plus.rs.
 * Zero dependencies, uses WebCrypto SHA-256/HKDF/HMAC + CSPRNG.
 * Ensures two browsers pairing with a 6-character code never send the code to the relay.
 */
(function () {
  "use strict";

  const TE = new TextEncoder();
  const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
  const A = P - 3n;
  const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
  const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
  const G = {
    x: 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
    y: 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n
  };
  const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const Z32 = new Uint8Array(32);

  function mod(a, m) { const r = a % m; return r >= 0n ? r : r + m; }
  function powMod(base, exp, m) {
    let r = 1n, b = mod(base, m), e = exp;
    while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
    return r;
  }
  function invMod(a, m) { return powMod(a, m - 2n, m); }
  function ptDouble(pt) {
    if (!pt || pt.y === 0n) return null;
    const s = mod((3n * pt.x * pt.x + A) * invMod(2n * pt.y, P), P);
    const x = mod(s * s - 2n * pt.x, P);
    const y = mod(s * (pt.x - x) - pt.y, P);
    return { x, y };
  }
  function ptAdd(p1, p2) {
    if (!p1) return p2;
    if (!p2) return p1;
    if (p1.x === p2.x) return p1.y === p2.y ? ptDouble(p1) : null;
    const s = mod((p2.y - p1.y) * invMod(p2.x - p1.x, P), P);
    const x = mod(s * s - p1.x - p2.x, P);
    const y = mod(s * (p1.x - x) - p1.y, P);
    return { x, y };
  }
  function ptSub(p1, p2) { return ptAdd(p1, p2 ? { x: p2.x, y: mod(-p2.y, P) } : null); }
  function ptMul(k, pt) {
    let r = null, add = pt, n = mod(k, N);
    while (n > 0n) { if (n & 1n) r = ptAdd(r, add); add = ptDouble(add); n >>= 1n; }
    return r;
  }
  function bytesToBig(bytes) {
    let v = 0n;
    for (let i = 0; i < bytes.length; i++) v = (v << 8n) | BigInt(bytes[i]);
    return v;
  }
  function bigToBytes32(v) {
    const out = new Uint8Array(32);
    let x = v;
    for (let i = 31; i >= 0; i--) { out[i] = Number(x & 0xffn); x >>= 8n; }
    return out;
  }
  function toHex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
    return s;
  }
  function fromHex(hex) {
    const clean = String(hex || "").trim();
    if (clean.length % 2 !== 0) throw new Error("bad_hex");
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  function encodeCompressed(pt) {
    if (!pt) throw new Error("identity_point");
    const out = new Uint8Array(33);
    out[0] = (pt.y & 1n) === 0n ? 0x02 : 0x03;
    out.set(bigToBytes32(pt.x), 1);
    return out;
  }
  function decodeCompressed(bytes) {
    if (bytes.length !== 33 || (bytes[0] !== 0x02 && bytes[0] !== 0x03)) throw new Error("bad_point");
    const x = bytesToBig(bytes.subarray(1, 33));
    if (x >= P) throw new Error("x_out_of_range");
    const rhs = mod(x * x * x + A * x + B, P);
    // P === 3 (mod 4) so sqrt is rhs^((P+1)/4) mod P
    const y = powMod(rhs, (P + 1n) >> 2n, P);
    if (mod(y * y, P) !== rhs) throw new Error("not_on_curve");
    const odd = (y & 1n) === 1n;
    const wantOdd = bytes[0] === 0x03;
    return { x, y: odd === wantOdd ? y : mod(-y, P) };
  }
  function concat(...parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  function u64le(n) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
    return b;
  }
  async function sha256(bytes) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  }
  async function hmac256(keyBytes, data) {
    const k = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
  }
  async function hkdfExpand(ikm, salt, info, len) {
    const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8);
    return new Uint8Array(bits);
  }
  function ctEq(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  let cachedM = null;
  let cachedN = null;

  async function hashToP256(seedStr) {
    const seed = TE.encode(seedStr);
    const ctrBuf = new Uint8Array(4);
    const dv = new DataView(ctrBuf.buffer);
    for (let ctr = 0; ctr < 1000; ctr++) {
      dv.setUint32(0, ctr, false);
      const dig = await sha256(concat(seed, ctrBuf));
      const comp = new Uint8Array(33);
      comp[0] = 0x02;
      comp.set(dig, 1);
      try {
        return decodeCompressed(comp);
      } catch (_) {}
    }
    throw new Error("hash_to_p256_failed");
  }

  async function getMN() {
    if (!cachedM) cachedM = await hashToP256("eph-v4-spake2p-M-p256|");
    if (!cachedN) cachedN = await hashToP256("eph-v4-spake2p-N-p256|");
    return { M: cachedM, N: cachedN };
  }

  function normalizeCode(raw) {
    let out = "";
    const s = String(raw || "").toUpperCase();
    for (let i = 0; i < s.length; i++) {
      if (ALPHA.includes(s[i])) out += s[i];
    }
    if (out.length !== 6) throw new Error("Room code must be 6 characters");
    return out;
  }

  async function deriveW0W1(codeClean, ctx) {
    const b0 = await sha256(TE.encode("eph-v4-spake2p-w0|" + codeClean + "|" + ctx));
    const b1 = await sha256(TE.encode("eph-v4-spake2p-w1|" + codeClean + "|" + ctx));
    const w0 = mod(bytesToBig(b0), N) || 1n;
    const w1 = mod(bytesToBig(b1), N) || 1n;
    return { w0, w1 };
  }

  function randomScalar() {
    const buf = new Uint8Array(32);
    for (;;) {
      crypto.getRandomValues(buf);
      const s = mod(bytesToBig(buf), N);
      if (s !== 0n) return s;
    }
  }

  function pushLp(arr, bytes) {
    arr.push(u64le(bytes.length));
    arr.push(bytes);
  }

  async function deriveKeys(ctx, pABytes, pBBytes, Z, V, w0) {
    const parts = [];
    pushLp(parts, TE.encode(ctx));
    pushLp(parts, pABytes);
    pushLp(parts, pBBytes);
    pushLp(parts, encodeCompressed(Z));
    pushLp(parts, encodeCompressed(V));
    pushLp(parts, bigToBytes32(w0));
    const tt = concat(...parts);
    const kMain = await sha256(concat(TE.encode("eph-v4-spake2p-kmain|"), tt));
    const okm = await hkdfExpand(kMain, Z32, TE.encode("eph-v4-spake2p-keys"), 96);
    const confirmA = await hmac256(okm.subarray(0, 32), tt);
    const confirmB = await hmac256(okm.subarray(32, 64), tt);
    const sessionKey = okm.slice(64, 96);
    okm.fill(0);
    const sasHash = await sha256(concat(TE.encode("eph-v4-spake2p-sas|"), tt));
    const sasHex = toHex(sasHash.subarray(0, 16));
    return { confirmA, confirmB, sessionKey, sasHex };
  }

  async function startProver(rawCode, ctx) {
    const clean = normalizeCode(rawCode);
    const { M } = await getMN();
    const { w0, w1 } = await deriveW0W1(clean, ctx);
    const x = randomScalar();
    const pA = ptAdd(ptMul(x, G), ptMul(w0, M));
    const L = ptMul(w1, G);
    const shareA = encodeCompressed(pA);
    return {
      shareHex: toHex(shareA),
      async finish(shareBHex) {
        const { N: ptN } = await getMN();
        const shareB = fromHex(shareBHex);
        const pB = decodeCompressed(shareB);
        const unblinded = ptSub(pB, ptMul(w0, ptN));
        const Z = ptMul(x, unblinded);
        const V = ptMul(x, L);
        return deriveKeys(ctx, shareA, shareB, Z, V, w0);
      }
    };
  }

  async function startVerifier(rawCode, ctx) {
    const clean = normalizeCode(rawCode);
    const { N: ptN } = await getMN();
    const { w0, w1 } = await deriveW0W1(clean, ctx);
    const y = randomScalar();
    const pB = ptAdd(ptMul(y, G), ptMul(w0, ptN));
    const shareB = encodeCompressed(pB);
    return {
      shareHex: toHex(shareB),
      async finish(shareAHex) {
        const { M } = await getMN();
        const shareA = fromHex(shareAHex);
        const pA = decodeCompressed(shareA);
        const unblinded = ptSub(pA, ptMul(w0, M));
        const Z = ptMul(y, unblinded);
        const V = ptMul(w1, unblinded);
        return deriveKeys(ctx, shareA, shareB, Z, V, w0);
      }
    };
  }

  window.EPH_SPAKE2P = {
    normalizeCode,
    toHex,
    fromHex,
    ctEq,
    startProver,
    startVerifier
  };
})();

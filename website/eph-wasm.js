/* Ephemeral Chat v4 WASM framing helper.
 * Loads Blood v0.0.22 wasm32-unknown-unknown SIMD128 ./wasm/eph_frame.wasm
 * with a byte-exact transparent JS fallback when WASM is unavailable.
 */
(function () {
  "use strict";

  const HEADER_LEN = 20;
  const TRAILER_LEN = 4;
  const MAGIC = [0x45, 0x50, 0x48, 0x34]; // "EPH4"

  const FRAME_TYPES = {
    MSG: 1,
    VOICE: 2,
    FILE_CHUNK: 3,
    TYPING: 4,
    LOCK: 5,
    NUKE: 6,
    BURN: 7
  };

  function jsCrc32(bytes) {
    let crc = 0xffffffff >>> 0;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc ^ bytes[i]) >>> 0;
      for (let b = 0; b < 8; b++) {
        const mask = (-(crc & 1)) >>> 0;
        crc = ((crc >>> 1) ^ (0xedb88320 & mask)) >>> 0;
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function jsFingerprintU32(bytes) {
    let h = 0x811c9dc5 >>> 0;
    for (let i = 0; i < bytes.length; i++) {
      h = Math.imul((h ^ bytes[i]) >>> 0, 0x01000193) >>> 0;
    }
    h = (h ^ (h >>> 16)) >>> 0;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h >>> 0;
  }

  function jsXorMask(bytes, key16) {
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      out[i] = bytes[i] ^ key16[i & 15];
    }
    return out;
  }

  function jsSealFrame(msgType, flags, ttlSec, seq, payloadBytes) {
    const total = HEADER_LEN + payloadBytes.length + TRAILER_LEN;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    out[0] = MAGIC[0]; out[1] = MAGIC[1]; out[2] = MAGIC[2]; out[3] = MAGIC[3];
    out[4] = 1;
    out[5] = msgType & 0xff;
    dv.setUint16(6, flags & 0xffff, true);
    dv.setUint32(8, ttlSec >>> 0, true);
    dv.setUint32(12, seq >>> 0, true);
    dv.setUint32(16, payloadBytes.length >>> 0, true);
    out.set(payloadBytes, HEADER_LEN);
    const crc = jsCrc32(out.subarray(0, HEADER_LEN + payloadBytes.length));
    dv.setUint32(HEADER_LEN + payloadBytes.length, crc >>> 0, true);
    return out;
  }

  function jsVerifyFrame(frameBytes) {
    if (!frameBytes || frameBytes.length < HEADER_LEN + TRAILER_LEN) return -1;
    if (frameBytes[0] !== MAGIC[0] || frameBytes[1] !== MAGIC[1] || frameBytes[2] !== MAGIC[2] || frameBytes[3] !== MAGIC[3]) return -2;
    if (frameBytes[4] !== 1) return -3;
    const dv = new DataView(frameBytes.buffer, frameBytes.byteOffset, frameBytes.byteLength);
    const plen = dv.getUint32(16, true);
    if (HEADER_LEN + plen + TRAILER_LEN !== frameBytes.length) return -4;
    const exp = dv.getUint32(HEADER_LEN + plen, true);
    const act = jsCrc32(frameBytes.subarray(0, HEADER_LEN + plen));
    if (exp !== act) return -5;
    return plen;
  }

  let wasmExports = null;
  let mode = "js-fallback";
  let loadPromise = null;

  async function initWasm(url) {
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        if (typeof WebAssembly === "undefined") return false;
        const res = await fetch(url || "./wasm/eph_frame.wasm", { cache: "no-store" });
        if (!res.ok) return false;
        const bytes = await res.arrayBuffer();
        const mod = await WebAssembly.instantiate(bytes, {});
        const e = mod.instance.exports;
        if (!e || !e.memory || !e.blood_alloc || !e.eph_frame_seal || !e.eph_frame_verify) return false;
        if (e.__wasm_call_ctors) e.__wasm_call_ctors();
        wasmExports = e;
        mode = "wasm-simd128";
        return true;
      } catch (_) {
        wasmExports = null;
        mode = "js-fallback";
        return false;
      }
    })();
    return loadPromise;
  }

  function withScratch(size, fn) {
    const e = wasmExports;
    const ptr = e.blood_alloc(Math.max(1, size), 16) >>> 0;
    if (!ptr) return null;
    try {
      return fn(e, ptr);
    } finally {
      e.blood_free(ptr, Math.max(1, size));
    }
  }

  function crc32(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!wasmExports) return jsCrc32(u);
    const res = withScratch(u.length, (e, ptr) => {
      new Uint8Array(e.memory.buffer).set(u, ptr);
      return e.eph_crc32(ptr, u.length) >>> 0;
    });
    return res === null ? jsCrc32(u) : res;
  }

  function fingerprintHex(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let h;
    if (wasmExports) {
      const res = withScratch(u.length, (e, ptr) => {
        new Uint8Array(e.memory.buffer).set(u, ptr);
        return e.eph_fingerprint_u32(ptr, u.length) >>> 0;
      });
      h = res === null ? jsFingerprintU32(u) : res;
    } else {
      h = jsFingerprintU32(u);
    }
    return h.toString(16).padStart(8, "0");
  }

  function simdXorMask(bytes, key16) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const k = key16 instanceof Uint8Array ? key16 : new Uint8Array(key16);
    if (!wasmExports || k.length < 16) return jsXorMask(u, k);
    const e = wasmExports;
    const dp = e.blood_alloc(Math.max(1, u.length), 16) >>> 0;
    const kp = e.blood_alloc(16, 16) >>> 0;
    if (!dp || !kp) {
      if (dp) e.blood_free(dp, Math.max(1, u.length));
      if (kp) e.blood_free(kp, 16);
      return jsXorMask(u, k);
    }
    try {
      const mem = new Uint8Array(e.memory.buffer);
      mem.set(u, dp);
      mem.set(k.subarray(0, 16), kp);
      e.eph_simd_xor_mask(dp, u.length, kp);
      return new Uint8Array(e.memory.buffer).slice(dp, dp + u.length);
    } finally {
      e.blood_free(dp, Math.max(1, u.length));
      e.blood_free(kp, 16);
    }
  }

  function sealFrame(msgType, flags, ttlSec, seq, payloadBytes) {
    const u = payloadBytes instanceof Uint8Array ? payloadBytes : new Uint8Array(payloadBytes);
    if (!wasmExports) return jsSealFrame(msgType, flags, ttlSec, seq, u);
    const total = HEADER_LEN + u.length + TRAILER_LEN;
    const e = wasmExports;
    const inPtr = e.blood_alloc(Math.max(1, u.length), 16) >>> 0;
    const outPtr = e.blood_alloc(total, 16) >>> 0;
    if (!inPtr || !outPtr) {
      if (inPtr) e.blood_free(inPtr, Math.max(1, u.length));
      if (outPtr) e.blood_free(outPtr, total);
      return jsSealFrame(msgType, flags, ttlSec, seq, u);
    }
    try {
      new Uint8Array(e.memory.buffer).set(u, inPtr);
      const written = e.eph_frame_seal(msgType & 0xff, flags & 0xffff, ttlSec >>> 0, seq >>> 0, inPtr, u.length, outPtr, total) >>> 0;
      if (written !== total) return jsSealFrame(msgType, flags, ttlSec, seq, u);
      return new Uint8Array(e.memory.buffer).slice(outPtr, outPtr + written);
    } finally {
      e.blood_free(inPtr, Math.max(1, u.length));
      e.blood_free(outPtr, total);
    }
  }

  function openFrame(frameBytes) {
    const u = frameBytes instanceof Uint8Array ? frameBytes : new Uint8Array(frameBytes);
    let plen;
    if (wasmExports) {
      const res = withScratch(u.length, (e, ptr) => {
        new Uint8Array(e.memory.buffer).set(u, ptr);
        return e.eph_frame_verify(ptr, u.length);
      });
      plen = res === null ? jsVerifyFrame(u) : res;
    } else {
      plen = jsVerifyFrame(u);
    }
    if (plen < 0) return { ok: false, error: plen };
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    return {
      ok: true,
      version: u[4],
      msgType: u[5],
      flags: dv.getUint16(6, true),
      ttlSec: dv.getUint32(8, true),
      seq: dv.getUint32(12, true),
      crc: dv.getUint32(HEADER_LEN + plen, true),
      payload: u.slice(HEADER_LEN, HEADER_LEN + plen)
    };
  }

  function simdFoldHex(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (wasmExports) {
      const res = withScratch(u.length, (e, ptr) => {
        new Uint8Array(e.memory.buffer).set(u, ptr);
        return e.eph_simd_checksum_fold(ptr, u.length) >>> 0;
      });
      if (res !== null) return res.toString(16).padStart(8, "0");
    }
    return fingerprintHex(u);
  }

  window.EPH_WASM = {
    FRAME_TYPES,
    HEADER_LEN,
    TRAILER_LEN,
    init: initWasm,
    getMode: () => mode,
    crc32,
    fingerprintHex,
    simdFoldHex,
    simdXorMask,
    sealFrame,
    openFrame,
    _jsFallback: { jsCrc32, jsFingerprintU32, jsSealFrame, jsVerifyFrame }
  };
})();

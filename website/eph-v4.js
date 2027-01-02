/* Ephemeral Chat v4 Interactive WS Relay + SPAKE2+ + WASM Transport Controller.
 * Zero disk writes (RAM only). Resilient across mobile backgrounding/foregrounding:
 * keeps room code, keys, and signaling alive across WhatsApp/iMessage app switches,
 * auto-reconnects WebSocket with keepalive ping/pong, replays SPAKE2+ deterministically,
 * and auto-populates + auto-joins invite links from #link=, #code=, ?join=, and ?code=.
 */
(function () {
  "use strict";

  const TE = new TextEncoder();
  const TD = new TextDecoder();
  const Z32 = new Uint8Array(32);
  const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const DEFAULT_RELAY = "https://ephemeral-relay.aleksbusiness1.workers.dev";
  const KEEPALIVE_MS = 20000;
  const PONG_TIMEOUT_MS = 12000;
  const MAX_BACKOFF_MS = 6000;
  const PENDING_HOST_KEY = "eph_pending_host_v1";
  const PENDING_HOST_TTL_MS = 5 * 60 * 1000;
  const NOTE_POLL_MS = 3000;
  const MAX_P1_RETRIES = 8;

  function makeClientId() {
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    let s = "";
    for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
    return s;
  }

  const st = {
    clientId: makeClientId(),
    ws: null,
    wsReady: false,
    explicitClose: false,
    reconnectTimer: 0,
    reconnectAttempts: 0,
    pingTimer: 0,
    pongTimer: 0,
    lastPongAt: 0,
    p1RetryTimer: 0,
    p1RetryCount: 0,
    hostReadyTimer: 0,
    p2Received: false,
    joinStallTimer: 0,
    iceRestartTimer: 0,
    relayHttp: "",
    relayWs: "",
    role: "host",
    codeClean: "",
    slot: "",
    wrapBytes: null,
    roomToken: "",
    iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }],
    pc: null,
    dc: null,
    dcOpen: false,
    spakeRole: null,
    spakeConfirmed: false,
    sessionKey: null,
    sasHex: "",
    seq: 0,
    locked: false,
    nuked: false,
    peerOnline: false,
    queuedIce: [],
    offerSent: false,
    answerSent: false,
    sendChain: Promise.resolve(),
    _hostKeysPending: null,
    _lastP1Share: "",
    _lastP2Msg: null,
    _lastEncryptedLink: "",
    _lastHandledInviteKey: ""
  };

  function $(id) { return document.getElementById(id); }

  function b64u(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function ub64u(text) {
    const s = String(text).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(s + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function hex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
    return s;
  }

  function randCode() {
    const b = new Uint8Array(6);
    crypto.getRandomValues(b);
    let s = "";
    for (let i = 0; i < 6; i++) s += ALPHA[b[i] % ALPHA.length];
    return s;
  }

  function fmtCode(clean) {
    const c = normalizeCode(clean);
    if (c.length <= 3) return c;
    return c.slice(0, 3) + "-" + c.slice(3, 6);
  }

  function normalizeCode(raw) {
    let out = "";
    const s = String(raw || "").toUpperCase();
    for (let i = 0; i < s.length; i++) {
      if (ALPHA.includes(s[i])) out += s[i];
    }
    return out;
  }

  async function sha256(bytes) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  }

  async function hkdfBytes(ikm, salt, info, len) {
    const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8);
    return new Uint8Array(bits);
  }

  async function importAes(rawBytes) {
    return crypto.subtle.importKey("raw", rawBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }

  async function sealJsonEnv(rawKey, obj) {
    const key = await importAes(rawKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, TE.encode(JSON.stringify(obj))));
    return { v: 1, iv: b64u(iv), ct: b64u(ct) };
  }

  async function openJsonEnv(rawKey, env) {
    const key = await importAes(rawKey);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64u(env.iv) }, key, ub64u(env.ct));
    return JSON.parse(TD.decode(pt));
  }

  async function deriveRoomMat(codeRaw) {
    const clean = normalizeCode(codeRaw);
    if (clean.length !== 6) throw new Error("Room code must be 6 characters, like K7M-2QD");
    const slotBytes = await sha256(TE.encode("eph-v3-slot|" + clean));
    const wrapBytes = await hkdfBytes(TE.encode(clean), Z32, TE.encode("eph-v3-wrap"), 32);
    return { clean, slot: hex(slotBytes), wrapBytes };
  }

  function normalizeRelayUrls(raw) {
    let u = String(raw || "").trim().replace(/\/+$/, "");
    if (!u) {
      const qs = new URLSearchParams(location.search);
      const q = qs.get("signal") || qs.get("relay");
      if (q) u = q.trim().replace(/\/+$/, "");
    }
    if (!u) {
      u = (window.__ephBridge && window.__ephBridge.DEFAULT_RELAY_URL) || DEFAULT_RELAY;
    }
    if (/^wss?:\/\//i.test(u)) {
      const ws = u.endsWith("/ws") ? u : u + "/ws";
      const http = ws.replace(/^ws/i, "http").replace(/\/ws$/i, "");
      return { http, ws };
    }
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    const http = u.replace(/\/ws$/i, "");
    const ws = http.replace(/^http/i, "ws") + "/ws";
    return { http, ws };
  }

  function setStatus(text, isErr, isBusy) {
    const ids = st.role === "host" ? ["relayHostState", "v4SpakeStatus"] : ["relayJoinState", "v4SpakeStatus"];
    ids.forEach((id) => {
      const el = $(id);
      if (el) {
        el.textContent = text;
        el.classList.toggle("err", Boolean(isErr));
        el.classList.toggle("is-busy", Boolean(isBusy));
      }
    });
  }

  function setJoinBtnState(label, busy) {
    const btn = $("relayJoin");
    if (!btn) return;
    const lbl = btn.querySelector(".btn-lbl");
    if (lbl) lbl.textContent = label;
    else btn.textContent = label;
    btn.classList.toggle("is-busy", Boolean(busy));
    btn.disabled = Boolean(busy);
  }

  function clearTimers() {
    if (st.reconnectTimer) { clearTimeout(st.reconnectTimer); st.reconnectTimer = 0; }
    if (st.pingTimer) { clearInterval(st.pingTimer); st.pingTimer = 0; }
    if (st.pongTimer) { clearTimeout(st.pongTimer); st.pongTimer = 0; }
    if (st.p1RetryTimer) { clearTimeout(st.p1RetryTimer); st.p1RetryTimer = 0; }
    if (st.hostReadyTimer) { clearTimeout(st.hostReadyTimer); st.hostReadyTimer = 0; }
    if (st.joinStallTimer) { clearTimeout(st.joinStallTimer); st.joinStallTimer = 0; }
    if (st.iceRestartTimer) { clearTimeout(st.iceRestartTimer); st.iceRestartTimer = 0; }
  }

  function savePendingHost(codeClean, relayHttp) {
    try {
      sessionStorage.setItem(PENDING_HOST_KEY, JSON.stringify({
        code: codeClean,
        relay: relayHttp,
        createdAt: Date.now()
      }));
    } catch (_) {}
  }

  function loadPendingHost() {
    try {
      const raw = sessionStorage.getItem(PENDING_HOST_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj.code !== "string" || !obj.createdAt) return null;
      if (Date.now() - Number(obj.createdAt) > PENDING_HOST_TTL_MS) {
        sessionStorage.removeItem(PENDING_HOST_KEY);
        return null;
      }
      return obj;
    } catch (_) {
      return null;
    }
  }

  function clearPendingHost() {
    try { sessionStorage.removeItem(PENDING_HOST_KEY); } catch (_) {}
  }

  function stopKeepalive() {
    if (st.pingTimer) { clearInterval(st.pingTimer); st.pingTimer = 0; }
    if (st.pongTimer) { clearTimeout(st.pongTimer); st.pongTimer = 0; }
  }

  function startKeepalive() {
    stopKeepalive();
    st.lastPongAt = Date.now();
    st.pingTimer = setInterval(() => {
      if (!st.ws || st.ws.readyState !== WebSocket.OPEN) return;
      try {
        wsSend({ type: "ping" });
        if (st.pongTimer) clearTimeout(st.pongTimer);
        st.pongTimer = setTimeout(() => {
          if (st.ws && Date.now() - st.lastPongAt >= PONG_TIMEOUT_MS) {
            try { st.ws.close(4000, "ping_timeout"); } catch (_) {}
          }
        }, PONG_TIMEOUT_MS);
      } catch (_) {}
    }, KEEPALIVE_MS);
  }

  function updateWasmBadge() {
    const b = $("v4WasmBadge");
    if (!b || !window.EPH_WASM) return;
    const m = window.EPH_WASM.getMode();
    b.textContent = m === "wasm-simd128" ? "WASM SIMD128" : "JS Fallback";
    b.classList.toggle("fallback", m !== "wasm-simd128");
    b.dataset.wasmMode = m;
  }

  function syncBridgeStatus() {
    if (!window.__ephBridge || !st.spakeConfirmed) return;
    const transportLabel = st.nuked
      ? "Wiped"
      : (st.dcOpen ? "P2P Direct" : (st.wsReady ? "E2EE Relay" : "Reconnecting"));
    window.__ephBridge.updateV4Status({
      peerOnline: st.peerOnline || st.dcOpen,
      transportLabel,
      locked: st.locked
    });
  }

  async function buildEncryptedLink() {
    const base = location.href.split("#")[0].split("?")[0];
    const relay = st.relayHttp || DEFAULT_RELAY;
    const isCustomRelay = relay && relay !== DEFAULT_RELAY;
    if (st.codeClean) {
      const linkKey = crypto.getRandomValues(new Uint8Array(32));
      const payload = isCustomRelay
        ? { c: st.codeClean, r: relay, t: Date.now() }
        : { c: st.codeClean, t: Date.now() };
      const env = await sealJsonEnv(linkKey, payload);
      return base + "#link=" + b64u(linkKey) + "." + env.iv + "." + env.ct;
    }
    if (st.slot && st.wrapBytes) {
      return base + (isCustomRelay ? "?signal=" + encodeURIComponent(relay) : "") + "#slot=" + st.slot + "." + b64u(st.wrapBytes);
    }
    return base;
  }

  async function openEncryptedLink(hash) {
    const body = String(hash || "").slice(6).split("&")[0];
    const parts = body.split(".");
    if (parts.length !== 3) return null;
    const linkKey = ub64u(parts[0]);
    if (linkKey.length !== 32) return null;
    try {
      const obj = await openJsonEnv(linkKey, { iv: parts[1], ct: parts[2] });
      if (!obj || typeof obj.c !== "string") return null;
      return { code: obj.c, relay: typeof obj.r === "string" ? obj.r : DEFAULT_RELAY };
    } finally {
      try { linkKey.fill(0); } catch (_) {}
    }
  }

  function buildShareLink() {
    if (st._lastEncryptedLink) return st._lastEncryptedLink;
    const base = location.href.split("#")[0].split("?")[0];
    const relay = st.relayHttp || DEFAULT_RELAY;
    const qs = (relay && relay !== DEFAULT_RELAY) ? "?signal=" + encodeURIComponent(relay) : "";
    if (st.codeClean) return base + qs + "#code=" + st.codeClean;
    return base;
  }

  function drawQrTo(canvasId, text) {
    const c = $(canvasId);
    if (!c) return;
    try {
      if (typeof window.__ephDrawQr === "function") {
        window.__ephDrawQr(c, text);
        c.hidden = false;
      }
    } catch (_) {}
  }

  function wsSend(obj) {
    if (st.ws && st.ws.readyState === WebSocket.OPEN) {
      st.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  async function encryptE2eeFrame(msgType, ttlSec, obj) {
    if (!st.sessionKey) throw new Error("Session key not established");
    st.seq += 1;
    const raw = TE.encode(JSON.stringify(obj));
    const framed = window.EPH_WASM
      ? window.EPH_WASM.sealFrame(msgType, 0, ttlSec || 0, st.seq, raw)
      : raw;
    const crcHex = window.EPH_WASM ? window.EPH_WASM.crc32(framed).toString(16).padStart(8, "0") : "";
    const key = await importAes(st.sessionKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, framed));
    return { env: { v: 1, iv: b64u(iv), ct: b64u(ct) }, seq: st.seq, crcHex };
  }

  async function decryptE2eeFrame(env) {
    if (!st.sessionKey) return null;
    const key = await importAes(st.sessionKey);
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64u(env.iv) }, key, ub64u(env.ct)));
    let payloadBytes = pt;
    let crcHex = "";
    let ttlSec = 0;
    let seq = 0;
    if (window.EPH_WASM) {
      const opened = window.EPH_WASM.openFrame(pt);
      if (!opened.ok) {
        if (window.__ephBridge) window.__ephBridge.addSys("Dropped tampered EPH4 frame (err " + opened.error + ")");
        return null;
      }
      payloadBytes = opened.payload;
      crcHex = opened.crc.toString(16).padStart(8, "0");
      ttlSec = opened.ttlSec;
      seq = opened.seq;
    }
    const obj = JSON.parse(TD.decode(payloadBytes));
    return { obj, crcHex, ttlSec, seq };
  }

  function sendPayload(msgType, ttlSec, obj) {
    const task = st.sendChain.then(async () => {
      const sealed = await encryptE2eeFrame(msgType, ttlSec, obj);
      const wire = JSON.stringify({ type: "frame", envelope: sealed.env });
      if (st.dcOpen && st.dc && st.dc.readyState === "open") {
        if (window.__ephBridge && window.__ephBridge.waitChannelDrain) {
          await window.__ephBridge.waitChannelDrain(st.dc);
        }
        st.dc.send(wire);
      } else if (!wsSend({ type: "frame", envelope: sealed.env })) {
        throw new Error("Connection paused, reconnecting...");
      }
      return sealed;
    });
    st.sendChain = task.catch(() => {});
    return task;
  }

  async function handleIncomingPayload(env) {
    try {
      const res = await decryptE2eeFrame(env);
      if (!res || !res.obj) return;
      if (window.__ephBridge) {
        window.__ephBridge.receiveV4Obj(res.obj, {
          crcHex: res.crcHex,
          ttlSec: res.ttlSec,
          seq: res.seq
        });
      }
    } catch (_) {
      if (window.__ephBridge) window.__ephBridge.addSys("Failed to decrypt incoming E2EE frame.");
    }
  }

  function cleanupTransport(preservePendingHost) {
    st.explicitClose = true;
    clearTimers();
    if (!preservePendingHost) clearPendingHost();
    try { if (st.dc) st.dc.close(); } catch (_) {}
    try { if (st.pc) st.pc.close(); } catch (_) {}
    try { if (st.ws) st.ws.close(); } catch (_) {}
    if (st.sessionKey) { try { st.sessionKey.fill(0); } catch (_) {} }
    if (st.wrapBytes) { try { st.wrapBytes.fill(0); } catch (_) {} }
    st.ws = null;
    st.wsReady = false;
    st.reconnectAttempts = 0;
    st.p1RetryCount = 0;
    st.p2Received = false;
    st.pc = null;
    st.dc = null;
    st.dcOpen = false;
    st.spakeRole = null;
    st.spakeConfirmed = false;
    st.sessionKey = null;
    st.wrapBytes = null;
    st.slot = "";
    st.codeClean = "";
    st.roomToken = "";
    st.peerOnline = false;
    st.queuedIce = [];
    st.offerSent = false;
    st.answerSent = false;
    st._hostKeysPending = null;
    st._lastP1Share = "";
    st._lastP2Msg = null;
    st._lastEncryptedLink = "";
    st.sendChain = Promise.resolve();
    setJoinBtnState("Join Room", false);
  }

  function scheduleRtcRestart() {
    if (st.role !== "host" || !st.peerOnline || st.nuked || st.locked || !st.spakeConfirmed) return;
    if (st.iceRestartTimer) return;
    st.iceRestartTimer = setTimeout(async () => {
      st.iceRestartTimer = 0;
      if (!st.pc || st.dcOpen || st.nuked || st.locked || !st.peerOnline) return;
      try {
        const off = await st.pc.createOffer({ iceRestart: true });
        await st.pc.setLocalDescription(off);
        const env = await sealJsonEnv(st.wrapBytes, { type: "offer", sdp: off.sdp, restart: true });
        wsSend({ type: "signal", envelope: env });
      } catch (_) {}
    }, 1500);
  }

  function setupPeerConnection() {
    if (st.pc && st.pc.connectionState !== "closed") return;
    try {
      st.pc = new RTCPeerConnection({ iceServers: st.iceServers, iceCandidatePoolSize: 2 });
    } catch (_) {
      return;
    }
    st.pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        wsSend({ type: "ice", candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate });
      }
    };
    st.pc.oniceconnectionstatechange = () => {
      if (!st.pc) return;
      const state = st.pc.iceConnectionState;
      if (state === "connected" || state === "completed") {
        syncBridgeStatus();
      } else if (state === "failed" || state === "disconnected") {
        st.dcOpen = false;
        syncBridgeStatus();
        if (state === "failed") scheduleRtcRestart();
      }
    };
    st.pc.onconnectionstatechange = () => {
      if (!st.pc) return;
      if (st.pc.connectionState === "failed") {
        st.dcOpen = false;
        syncBridgeStatus();
        scheduleRtcRestart();
      }
    };
    const bindDc = (dc) => {
      st.dc = dc;
      try { dc.binaryType = "arraybuffer"; } catch (_) {}
      dc.onopen = () => { st.dcOpen = true; syncBridgeStatus(); };
      dc.onclose = () => { st.dcOpen = false; syncBridgeStatus(); };
      dc.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          if (window.__ephBridge && window.__ephBridge.receiveBinaryFrame) {
            window.__ephBridge.receiveBinaryFrame(ev.data);
          }
          return;
        }
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed && parsed.type === "frame" && parsed.envelope) handleIncomingPayload(parsed.envelope);
        } catch (_) {}
      };
    };
    try {
      bindDc(st.pc.createDataChannel("eph4", { ordered: true, negotiated: true, id: 0 }));
    } catch (_) {}
    for (const c of st.queuedIce.splice(0)) {
      st.pc.addIceCandidate(c).catch(() => {});
    }
  }

  async function maybeSendRtcOffer(forceRestart) {
    if (st.role !== "host" || !st.peerOnline || !st.wrapBytes) return;
    if (!forceRestart && st.offerSent) return;
    setupPeerConnection();
    if (!st.pc) return;
    st.offerSent = true;
    try {
      const off = await st.pc.createOffer(forceRestart ? { iceRestart: true } : undefined);
      await st.pc.setLocalDescription(off);
      const env = await sealJsonEnv(st.wrapBytes, { type: "offer", sdp: off.sdp, restart: Boolean(forceRestart) });
      wsSend({ type: "signal", envelope: env });
    } catch (_) {
      st.offerSent = false;
    }
  }

  async function sendPeerP1(forceNew, resetRetries) {
    if (!window.EPH_SPAKE2P || st.role !== "peer" || !st.codeClean || st.spakeConfirmed) return;
    if (st.p1RetryTimer) { clearTimeout(st.p1RetryTimer); st.p1RetryTimer = 0; }
    if (resetRetries) st.p1RetryCount = 0;
    st.p2Received = false;
    if (forceNew || !st.spakeRole) {
      st.spakeRole = await window.EPH_SPAKE2P.startProver(st.codeClean, st.slot);
    }
    if (wsSend({ type: "spake", step: "p1", payload: { share: st.spakeRole.shareHex } })) {
      setStatus(
        st.peerOnline
          ? "Securing room " + fmtCode(st.codeClean) + "..."
          : "Waiting for host to open room " + fmtCode(st.codeClean) + "...",
        false,
        true
      );
      // Bounded deterministic retries reusing the exact same prover share (idempotent across wake/replay).
      if (st.p1RetryCount < MAX_P1_RETRIES) {
        st.p1RetryTimer = setTimeout(() => {
          st.p1RetryTimer = 0;
          if (!st.spakeConfirmed && !st.p2Received && st.wsReady && st.peerOnline) {
            st.p1RetryCount += 1;
            sendPeerP1(false, false);
          }
        }, 2500);
      }
    }
  }

  async function startSpakeRound() {
    if (!window.EPH_SPAKE2P || st.spakeConfirmed) return;
    if (st.role === "peer" && st.codeClean) {
      await sendPeerP1(false);
    } else if (st.role === "host" && st.codeClean) {
      if (!st.spakeRole) st.spakeRole = await window.EPH_SPAKE2P.startVerifier(st.codeClean, st.slot);
    }
  }

  function sendLockOverRelay() {
    clearPendingHost();
    st.locked = true;
    wsSend({ type: "lock", token: st.roomToken });
    if (st.relayHttp && st.slot) {
      fetch(st.relayHttp + "/room/" + st.slot + "/lock", {
        method: "POST",
        headers: st.roomToken ? { "X-Room-Token": st.roomToken } : {}
      }).catch(() => {});
    }
    if (st.spakeConfirmed) {
      sendPayload(5, 0, { t: "lock" }).catch(() => {});
    }
    syncBridgeStatus();
  }

  function sendNukeOverRelay() {
    clearPendingHost();
    const slot = st.slot;
    const http = st.relayHttp;
    const tok = st.roomToken;
    st.nuked = true;
    st.locked = true;
    const p1 = st.spakeConfirmed ? sendPayload(6, 0, { t: "nuke" }).catch(() => {}) : Promise.resolve();
    let p2 = Promise.resolve();
    if (st.wsReady && wsSend({ type: "nuke", room: slot, token: tok })) {
      // Broadcast over WS instantaneously.
    } else if (http && slot) {
      p2 = fetch(http + "/room/" + slot + "/nuke", {
        method: "POST",
        headers: tok ? { "X-Room-Token": tok } : {}
      }).catch(() => {});
    }
    return Promise.race([Promise.all([p1, p2]), new Promise((r) => setTimeout(r, 250))]).then(cleanupTransport);
  }

  async function finalizeWithSessionKey(keys) {
    clearPendingHost();
    if (st.p1RetryTimer) { clearTimeout(st.p1RetryTimer); st.p1RetryTimer = 0; }
    if (st.hostReadyTimer) { clearTimeout(st.hostReadyTimer); st.hostReadyTimer = 0; }
    if (st.joinStallTimer) { clearTimeout(st.joinStallTimer); st.joinStallTimer = 0; }
    setJoinBtnState("Join Room", false);
    st.sessionKey = keys.sessionKey;
    st.sasHex = keys.sasHex;
    st.spakeConfirmed = true;
    st.peerOnline = true;
    const fp = window.EPH_WASM ? window.EPH_WASM.simdFoldHex(TE.encode(keys.sasHex)) : keys.sasHex.slice(0, 8);
    const badge = $("drawerSuite");
    if (badge) badge.textContent = "SPAKE2+ P-256 / EPH4 FP " + fp;
    setStatus("SPAKE2+ verified. FP " + fp, false, false);

    if (window.__ephBridge) {
      await window.__ephBridge.attachV4Transport({
        mode: "v4",
        role: st.role,
        peerOnline: true,
        sasHex: keys.sasHex,
        transportLabel: st.dcOpen ? "P2P Direct" : "E2EE Relay",
        sendObj: (obj, frameType, ttlSec) => sendPayload(frameType || 1, ttlSec || 0, obj),
        getDc: () => (st.dcOpen && st.dc && st.dc.readyState === "open" ? st.dc : null),
        getPc: () => st.pc,
        isDcOpen: () => Boolean(st.dcOpen && st.dc && st.dc.readyState === "open"),
        sendRawBinary: (buf) => {
          if (!st.dcOpen || !st.dc || st.dc.readyState !== "open") return false;
          st.dc.send(buf);
          return true;
        },
        lock: sendLockOverRelay,
        nuke: sendNukeOverRelay,
        onTyping: (typing) => wsSend({ type: "presence", typing: Boolean(typing) }),
        getShareInfo: () => ({ link: buildShareLink(), code: fmtCode(st.codeClean) }),
        reset: () => {
          st.nuked = false;
          st.locked = false;
          st._lastEncryptedLink = "";
          cleanupTransport();
        }
      });
      window.__ephBridge.addSys("Encrypted room live. Tap the shield badge above to compare safety digits.");
    }
    maybeSendRtcOffer(false);
  }

  async function handleWsMessage(msg) {
    if (msg.type === "pong") {
      st.lastPongAt = Date.now();
      if (st.pongTimer) { clearTimeout(st.pongTimer); st.pongTimer = 0; }
      return;
    }
    if (msg.type === "joined") {
      st.wsReady = true;
      st.reconnectAttempts = 0;
      st.lastPongAt = Date.now();
      startKeepalive();
      if (msg.token) st.roomToken = msg.token;
      if (Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
        st.iceServers = msg.iceServers;
      }
      st.peerOnline = msg.peerPresent !== undefined ? Boolean(msg.peerPresent) : (msg.peers || 1) >= 2;

      if (st.spakeConfirmed) {
        // Resumed existing live room after mobile backgrounding; keep sessionKey intact.
        syncBridgeStatus();
        if (st.role === "host" && st.peerOnline && !st.dcOpen) {
          scheduleRtcRestart();
        }
        return;
      }

      if (st.role === "host") {
        setStatus(
          st.peerOnline
            ? "Peer joined. Completing handshake..."
            : "Link ready. Waiting for peer to open...",
          false,
          true
        );
        await startSpakeRound();
        if (st.peerOnline && !st.spakeConfirmed) {
          if (st.hostReadyTimer) clearTimeout(st.hostReadyTimer);
          st.hostReadyTimer = setTimeout(() => {
            st.hostReadyTimer = 0;
            if (!st.spakeConfirmed && st.wsReady && st.role === "host") {
              wsSend({ type: "spake", step: "host-ready", payload: {} });
            }
          }, 800);
        }
      } else {
        await startSpakeRound();
      }
      syncBridgeStatus();
    } else if (msg.type === "peer-joined") {
      st.peerOnline = true;
      syncBridgeStatus();
      if (!st.spakeConfirmed) {
        if (st.role === "peer") {
          // Host just came online or returned from backgrounding; re-send the same p1 idempotently!
          await sendPeerP1(false, true);
        } else {
          setStatus("Peer joined. Completing handshake...", false, true);
          if (!st.spakeRole) await startSpakeRound();
          if (st.hostReadyTimer) clearTimeout(st.hostReadyTimer);
          st.hostReadyTimer = setTimeout(() => {
            st.hostReadyTimer = 0;
            if (!st.spakeConfirmed && st.wsReady && st.role === "host") {
              wsSend({ type: "spake", step: "host-ready", payload: {} });
            }
          }, 800);
        }
      } else if (st.role === "host" && !st.dcOpen) {
        maybeSendRtcOffer(Boolean(st.pc));
      }
    } else if (msg.type === "peer-left") {
      st.peerOnline = false;
      if (window.__ephBridge && st.spakeConfirmed) {
        window.__ephBridge.updateV4Status({ peerOnline: false, peerTyping: false });
      } else if (!st.spakeConfirmed && st.role === "peer") {
        setStatus("Waiting for host to reconnect...", false, true);
      }
    } else if (msg.type === "spake") {
      if (!window.EPH_SPAKE2P || st.spakeConfirmed) return;
      if (msg.step === "host-ready" && st.role === "peer") {
        await sendPeerP1(false, true);
        return;
      }
      if (msg.step === "p1" && st.role === "host") {
        if (st.hostReadyTimer) { clearTimeout(st.hostReadyTimer); st.hostReadyTimer = 0; }
        try {
          const shareIn = String((msg.payload && msg.payload.share) || "");
          if (shareIn && shareIn === st._lastP1Share && st._lastP2Msg && st._hostKeysPending) {
            wsSend(st._lastP2Msg);
            return;
          }
          st.spakeRole = await window.EPH_SPAKE2P.startVerifier(st.codeClean, st.slot);
          const keys = await st.spakeRole.finish(shareIn);
          const p2Msg = {
            type: "spake",
            step: "p2",
            payload: { share: st.spakeRole.shareHex, confirm: window.EPH_SPAKE2P.toHex(keys.confirmB) }
          };
          st._lastP1Share = shareIn;
          st._lastP2Msg = p2Msg;
          st._hostKeysPending = keys;
          wsSend(p2Msg);
          setStatus("Peer joined. Verifying room code...", false, true);
        } catch (_) {
          setStatus("SPAKE2+ mismatch rejected.", true, false);
        }
      } else if (msg.step === "p2" && st.role === "peer" && st.spakeRole) {
        if (st.p1RetryTimer) { clearTimeout(st.p1RetryTimer); st.p1RetryTimer = 0; }
        st.p2Received = true;
        try {
          const keys = await st.spakeRole.finish(msg.payload.share);
          const peerB = window.EPH_SPAKE2P.fromHex(msg.payload.confirm);
          if (!window.EPH_SPAKE2P.ctEq(keys.confirmB, peerB)) {
            setStatus("Room code mismatch! Handshake rejected.", true, false);
            setJoinBtnState("Retry Join", false);
            return;
          }
          wsSend({
            type: "spake",
            step: "confirm",
            payload: { confirm: window.EPH_SPAKE2P.toHex(keys.confirmA) }
          });
          await finalizeWithSessionKey(keys);
        } catch (_) {
          setStatus("Room code mismatch! Handshake rejected.", true, false);
          setJoinBtnState("Retry Join", false);
        }
      } else if (msg.step === "confirm" && st.role === "host" && st._hostKeysPending) {
        const peerA = window.EPH_SPAKE2P.fromHex(msg.payload.confirm);
        if (!window.EPH_SPAKE2P.ctEq(st._hostKeysPending.confirmA, peerA)) {
          setStatus("Peer failed SPAKE2+ confirmation.", true, false);
          return;
        }
        const k = st._hostKeysPending;
        st._hostKeysPending = null;
        await finalizeWithSessionKey(k);
      }
    } else if (msg.type === "signal" && msg.envelope) {
      try {
        const sdpObj = await openJsonEnv(st.wrapBytes, msg.envelope);
        setupPeerConnection();
        if (!st.pc) return;
        if (sdpObj.type === "offer" && st.role === "peer" && (!st.answerSent || sdpObj.restart)) {
          st.answerSent = true;
          await st.pc.setRemoteDescription({ type: "offer", sdp: sdpObj.sdp });
          const ans = await st.pc.createAnswer();
          await st.pc.setLocalDescription(ans);
          const env = await sealJsonEnv(st.wrapBytes, { type: "answer", sdp: ans.sdp });
          wsSend({ type: "signal", envelope: env });
        } else if (sdpObj.type === "answer" && st.role === "host") {
          await st.pc.setRemoteDescription({ type: "answer", sdp: sdpObj.sdp });
        }
      } catch (_) {}
    } else if (msg.type === "ice" && msg.candidate) {
      if (st.pc && st.pc.remoteDescription) {
        st.pc.addIceCandidate(msg.candidate).catch(() => {});
      } else {
        st.queuedIce.push(msg.candidate);
      }
    } else if (msg.type === "frame" && msg.envelope) {
      await handleIncomingPayload(msg.envelope);
    } else if (msg.type === "presence") {
      st.peerOnline = true;
      if (window.__ephBridge && st.spakeConfirmed) {
        window.__ephBridge.updateV4Status({ peerOnline: true, peerTyping: Boolean(msg.typing) });
      }
    } else if (msg.type === "room-locked") {
      st.locked = true;
      if (window.__ephBridge) window.__ephBridge.onV4Lock();
    } else if (msg.type === "room-nuked") {
      st.nuked = true;
      if (window.__ephBridge) window.__ephBridge.onV4Nuke(msg.reason || "panic");
      cleanupTransport();
    } else if (msg.type === "error") {
      const errMsg = String(msg.error || "unknown");
      setStatus("Relay error: " + errMsg, true, false);
      if (st.role === "peer") setJoinBtnState("Retry Join", false);
    }
  }

  function scheduleReconnect() {
    if (st.explicitClose || st.nuked || st.locked || !st.slot || !st.codeClean) return;
    if (st.reconnectTimer) return;
    const delay = Math.min(MAX_BACKOFF_MS, 500 * Math.pow(2, st.reconnectAttempts));
    st.reconnectAttempts += 1;
    if (!st.spakeConfirmed) {
      setStatus("Reconnecting to room " + fmtCode(st.codeClean) + "...", false, true);
    }
    st.reconnectTimer = setTimeout(() => {
      st.reconnectTimer = 0;
      if (!st.explicitClose && !st.nuked && !st.locked && st.slot && st.relayHttp) {
        connectWs({ http: st.relayHttp, ws: st.relayWs }, true);
      }
    }, delay);
  }

  function connectWs(urls, isReconnect) {
    stopKeepalive();
    if (st.reconnectTimer) { clearTimeout(st.reconnectTimer); st.reconnectTimer = 0; }
    if (st.ws) {
      try {
        st.ws.onopen = null;
        st.ws.onmessage = null;
        st.ws.onclose = null;
        st.ws.onerror = null;
        st.ws.close();
      } catch (_) {}
      st.ws = null;
    }
    st.explicitClose = false;
    st.relayHttp = urls.http;
    st.relayWs = urls.ws;
    const wsUrl = st.slot ? urls.ws + "?room=" + encodeURIComponent(st.slot) : urls.ws;
    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (_) {
      setStatus("Could not reach WS relay " + urls.ws, true, false);
      if (st.role === "peer") setJoinBtnState("Retry Join", false);
      scheduleReconnect();
      return;
    }
    st.ws = ws;
    ws.onopen = () => {
      if (st.ws !== ws) return;
      st.wsReady = true;
      st.lastPongAt = Date.now();
      const payload = {
        type: "join",
        room: st.slot,
        role: st.role,
        clientId: st.clientId
      };
      if (st.roomToken) payload.token = st.roomToken;
      wsSend(payload);
    };
    ws.onmessage = (ev) => {
      if (st.ws !== ws) return;
      try { handleWsMessage(JSON.parse(ev.data)); } catch (_) {}
    };
    ws.onclose = () => {
      if (st.ws !== ws) return;
      stopKeepalive();
      st.wsReady = false;
      syncBridgeStatus();
      if (!st.explicitClose && !st.nuked && !st.locked) {
        scheduleReconnect();
      }
    };
    ws.onerror = () => {
      if (st.ws !== ws) return;
      if (!isReconnect) {
        setStatus("Connection interrupted. Retrying relay...", true, true);
      }
    };
  }

  function resumeActiveRoomIfNeeded() {
    if (st.explicitClose || st.nuked || st.locked || !st.slot || !st.codeClean || !st.relayHttp) return;
    const stale = st.wsReady && st.lastPongAt > 0 && (Date.now() - st.lastPongAt > 18000);
    const dead = !st.ws || st.ws.readyState === WebSocket.CLOSED || st.ws.readyState === WebSocket.CLOSING || stale;
    if (dead) {
      st.reconnectAttempts = 0;
      connectWs({ http: st.relayHttp, ws: st.relayWs }, true);
    } else if (st.ws.readyState === WebSocket.OPEN) {
      try { wsSend({ type: "ping" }); } catch (_) {}
    }
  }

  async function hostRoomV4(ev, presetCode) {
    if (ev && typeof ev.preventDefault === "function") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    try {
      cleanupTransport();
      st.explicitClose = false;
      st.nuked = false;
      st.locked = false;
      st.role = "host";
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl") && urls.http === DEFAULT_RELAY && $("relayUrl").value.trim() === DEFAULT_RELAY) {
        $("relayUrl").value = "";
      }
      const chosenCode = (presetCode && normalizeCode(presetCode).length === 6) ? normalizeCode(presetCode) : randCode();
      const mat = await deriveRoomMat(chosenCode);
      st.codeClean = mat.clean;
      st.slot = mat.slot;
      st.wrapBytes = mat.wrapBytes;
      const codeEl = $("relayRoomCode");
      if (codeEl) codeEl.textContent = fmtCode(mat.clean);
      st.relayHttp = urls.http;
      st.relayWs = urls.ws;
      const link = await buildEncryptedLink();
      st._lastEncryptedLink = link;
      const linkEl = $("relayInviteLink");
      if (linkEl) linkEl.value = link;
      const hostOut = $("relayHostOut");
      if (hostOut) hostOut.hidden = false;
      const qrWrap = $("relayQrWrap");
      if (qrWrap && !qrWrap.hidden) drawQrTo("relayQr", link);
      savePendingHost(mat.clean, urls.http);
      setStatus("Connecting to zero-disk relay...", false, true);
      connectWs(urls, false);
    } catch (e) {
      setStatus(e && e.message ? e.message : "Failed to create room", true, false);
    }
  }

  async function joinRoomV4(ev) {
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    try {
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl") && urls.http === DEFAULT_RELAY && $("relayUrl").value.trim() === DEFAULT_RELAY) {
        $("relayUrl").value = "";
      }
      const codeVal = $("relayRoomIn") ? $("relayRoomIn").value : "";
      const mat = await deriveRoomMat(codeVal);
      if ($("relayRoomIn")) $("relayRoomIn").value = fmtCode(mat.clean);
      cleanupTransport();
      st.explicitClose = false;
      st.nuked = false;
      st.locked = false;
      st.role = "peer";
      st.codeClean = mat.clean;
      st.slot = mat.slot;
      st.wrapBytes = mat.wrapBytes;
      setJoinBtnState("Connecting...", true);
      setStatus("Connecting to room " + fmtCode(mat.clean) + "...", false, true);
      st.joinStallTimer = setTimeout(() => {
        st.joinStallTimer = 0;
        if (!st.spakeConfirmed && st.role === "peer") {
          setJoinBtnState("Retry Join", false);
          setStatus(
            st.wsReady
              ? "Still waiting for host (" + fmtCode(st.codeClean) + "). Tap Retry Join if needed."
              : "Relay slow or unreachable. Tap Retry Join.",
            false,
            true
          );
        }
      }, 10000);
      connectWs(urls, false);
    } catch (e) {
      setJoinBtnState("Join Room", false);
      setStatus(e && e.message ? e.message : "Failed to join room", true, false);
    }
  }

  async function parseInviteFromLocation() {
    const hash = location.hash || "";
    if (hash.startsWith("#note=")) return null;
    const qs = new URLSearchParams(location.search);
    const sig = (qs.get("signal") || qs.get("relay") || "").trim();

    if (hash.startsWith("#link=")) {
      const parsed = await openEncryptedLink(hash);
      if (!parsed || normalizeCode(parsed.code).length !== 6) return { invalid: true, key: hash };
      return { code: normalizeCode(parsed.code), relay: parsed.relay || sig || DEFAULT_RELAY, key: hash };
    }
    if (hash.startsWith("#code=")) {
      const raw = decodeURIComponent(hash.slice(6).split("&")[0] || "");
      const clean = normalizeCode(raw);
      if (clean.length !== 6) return { invalid: true, key: hash };
      return { code: clean, relay: sig || DEFAULT_RELAY, key: hash };
    }
    const qCode = (qs.get("join") || qs.get("code") || "").trim();
    if (qCode) {
      const clean = normalizeCode(qCode);
      if (clean.length !== 6) return { invalid: true, key: qCode };
      return { code: clean, relay: sig || DEFAULT_RELAY, key: "q:" + clean };
    }
    return null;
  }

  async function checkIncomingInvite() {
    const qs = new URLSearchParams(location.search);
    const sig = (qs.get("signal") || qs.get("relay") || "").trim();
    if ($("relayUrl")) {
      if (sig && sig !== DEFAULT_RELAY) $("relayUrl").value = sig;
      else if ($("relayUrl").value.trim() === DEFAULT_RELAY) $("relayUrl").value = "";
    }

    let invite = null;
    try {
      invite = await parseInviteFromLocation();
    } catch (_) {
      setStatus("Encrypted invite link could not be opened.", true, false);
      return;
    }

    if (!invite) {
      // Recover pending host room if mobile OS discarded/reloaded the tab while sharing the link.
      const pending = loadPendingHost();
      if (pending && !st.slot && !st.spakeConfirmed && !(location.hash || "").startsWith("#note=")) {
        if ($("relayUrl") && pending.relay && pending.relay !== DEFAULT_RELAY) $("relayUrl").value = pending.relay;
        if (window.__ephBridge) window.__ephBridge.setMode("relay");
        await hostRoomV4(null, pending.code);
        return;
      }
      if (sig && window.__ephBridge && !(location.hash || "")) {
        window.__ephBridge.setMode("relay");
      }
      return;
    }

    if (invite.key === st._lastHandledInviteKey && (st.wsReady || st.spakeConfirmed)) return;
    st._lastHandledInviteKey = invite.key;

    try {
      const cleanUrl = location.pathname + (sig ? "?signal=" + encodeURIComponent(sig) : "");
      history.replaceState(null, "", cleanUrl);
    } catch (_) {}

    if (invite.invalid) {
      if (window.__ephBridge) window.__ephBridge.setMode("join");
      setStatus("Invite link was invalid or incomplete.", true, false);
      return;
    }

    if ($("relayUrl")) $("relayUrl").value = (invite.relay && invite.relay !== DEFAULT_RELAY) ? invite.relay : "";
    if ($("relayRoomIn")) $("relayRoomIn").value = fmtCode(invite.code);
    if (window.__ephBridge) window.__ephBridge.setMode("join");
    await joinRoomV4();
  }

  function wireV4Ui() {
    const rc = $("relayCreate");
    if (rc) rc.addEventListener("click", hostRoomV4, true);
    const rj = $("relayJoin");
    if (rj) rj.addEventListener("click", joinRoomV4, true);

    const codeInput = $("relayRoomIn");
    if (codeInput) {
      codeInput.addEventListener("input", () => {
        const clean = normalizeCode(codeInput.value).slice(0, 6);
        const formatted = clean.length > 3 ? clean.slice(0, 3) + "-" + clean.slice(3) : clean;
        if (codeInput.value !== formatted) {
          codeInput.value = formatted;
        }
      });
    }

    window.addEventListener("hashchange", checkIncomingInvite);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) resumeActiveRoomIfNeeded();
    });
    window.addEventListener("pageshow", resumeActiveRoomIfNeeded);
    window.addEventListener("online", resumeActiveRoomIfNeeded);

    checkIncomingInvite();
  }

  /* ===================================================================
   * v3.7.0: One-Sided Sealed Note Controller (Privnote+ w/ Live Chat)
   * =================================================================== */
  const NOTE_CACHE_KEY = "eph_sealed_notes_v1";
  const NOTE_MAX_FILE_BYTES = 2.5 * 1024 * 1024;
  let noteSelectedTtl = 86400000;
  let noteAttachedFile = null;
  let activeRecipientNote = null;
  let notePollTimer = 0;
  let lastCreatedNoteRoomCode = "";

  function loadNoteCache() {
    try {
      const raw = localStorage.getItem(NOTE_CACHE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const now = Date.now();
      return arr.filter((n) => n && n.noteId && n.expiresAt > now).slice(0, 20);
    } catch (_) {
      return [];
    }
  }

  function saveNoteCache(list) {
    try {
      const now = Date.now();
      const cleaned = (list || []).filter((n) => n && n.noteId && n.expiresAt > now).slice(0, 20);
      localStorage.setItem(NOTE_CACHE_KEY, JSON.stringify(cleaned));
    } catch (_) {}
  }

  function fmtRemaining(expiresAt) {
    const ms = Math.max(0, Number(expiresAt) - Date.now());
    if (ms <= 0) return "Expired";
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return Math.max(1, mins) + "m left";
    const hrs = Math.floor(mins / 60);
    if (hrs < 48) return hrs + "h left";
    return Math.floor(hrs / 24) + "d left";
  }

  function setNoteCreateStatus(text, isErr) {
    const el = $("noteCreateState");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("err", Boolean(isErr));
  }

  function setNoteViewStatus(text, isErr) {
    const el = $("noteViewState");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("err", Boolean(isErr));
  }

  function getNoteApiBase() {
    const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
    return urls.http;
  }

  function statusLabelForNote(status) {
    if (status === "chat_started") return { text: "Chat Ready", cls: "is-chat" };
    if (status === "read") return { text: "Read & Burned", cls: "is-read" };
    if (status === "expired") return { text: "Expired", cls: "is-expired" };
    return { text: "Sealed", cls: "is-sealed" };
  }

  function renderNoteCache() {
    const strip = $("noteCacheStrip");
    const listEl = $("noteCacheList");
    if (!strip || !listEl) return;
    const items = loadNoteCache();
    listEl.textContent = "";
    if (items.length === 0) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    for (const item of items) {
      const card = document.createElement("div");
      card.className = "note-cache-item";
      card.dataset.noteId = item.noteId;

      const top = document.createElement("div");
      top.className = "note-cache-item-top";
      const badge = document.createElement("span");
      const meta = statusLabelForNote(item.status);
      badge.className = "note-status-chip " + meta.cls;
      badge.textContent = meta.text;
      const exp = document.createElement("span");
      exp.className = "note-expiry-text";
      exp.textContent = (item.roomCode ? fmtCode(item.roomCode) + " · " : "") + fmtRemaining(item.expiresAt);
      top.appendChild(badge);
      top.appendChild(exp);

      const acts = document.createElement("div");
      acts.className = "note-cache-actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn small";
      copyBtn.textContent = "Copy Link";
      copyBtn.addEventListener("click", () => {
        if (window.__ephCopyText) window.__ephCopyText(item.link, "Sealed note link copied", copyBtn, null, "No link");
      });
      acts.appendChild(copyBtn);

      if (item.roomCode && item.allowChatStart) {
        const joinBtn = document.createElement("button");
        joinBtn.type = "button";
        joinBtn.className = item.status === "chat_started" ? "btn primary small" : "btn ghost small";
        joinBtn.textContent = item.status === "chat_started" ? "Join Live Chat" : "Open Chat";
        joinBtn.addEventListener("click", () => {
          if (window.__ephBridge) {
            window.__ephBridge.setPhase("forge");
            window.__ephBridge.setMode("relay");
          }
          hostRoomV4(null, item.roomCode);
        });
        acts.appendChild(joinBtn);
      }

      if (item.status === "sealed" && item.ownerToken) {
        const revokeBtn = document.createElement("button");
        revokeBtn.type = "button";
        revokeBtn.className = "btn danger small";
        revokeBtn.textContent = "Revoke";
        revokeBtn.addEventListener("click", async () => {
          try {
            await fetch(getNoteApiBase() + "/api/note/" + encodeURIComponent(item.noteId), {
              method: "DELETE",
              headers: { "X-Owner-Token": item.ownerToken }
            });
          } catch (_) {}
          const next = loadNoteCache().filter((n) => n.noteId !== item.noteId);
          saveNoteCache(next);
          renderNoteCache();
          if (window.__ephBridge && window.__ephBridge.toast) window.__ephBridge.toast("Sealed note revoked & wiped.");
        });
        acts.appendChild(revokeBtn);
      }

      card.appendChild(top);
      card.appendChild(acts);
      listEl.appendChild(card);
    }
  }

  function syncNotePoller() {
    const items = loadNoteCache();
    const shouldPoll = items.some((n) => n.allowChatStart && n.roomCode && n.status !== "expired" && !(n.status === "chat_started" && n.chatAutoOpenedAt));
    if (shouldPoll && !notePollTimer) {
      notePollTimer = setInterval(() => {
        if (document.visibilityState === "visible") {
          refreshNoteCacheStatuses();
        }
      }, NOTE_POLL_MS);
    } else if (!shouldPoll && notePollTimer) {
      clearInterval(notePollTimer);
      notePollTimer = 0;
    }
  }

  async function refreshNoteCacheStatuses() {
    const items = loadNoteCache();
    if (!items.length) {
      syncNotePoller();
      return;
    }
    const api = getNoteApiBase();
    let changed = false;
    let autoOpenItem = null;
    for (const item of items) {
      if (item.status === "expired") continue;
      // Do NOT skip "read" notes when allowChatStart is enabled: recipient may click Reply in Live Chatroom after reading!
      if (item.status === "read" && !item.allowChatStart) continue;
      if (item.status === "chat_started" && item.chatAutoOpenedAt) continue;
      try {
        const res = await fetch(api + "/api/note/" + encodeURIComponent(item.noteId) + "/meta", { cache: "no-store" });
        if (res.status === 404) {
          item.status = "expired";
          changed = true;
        } else if (res.ok) {
          const data = await res.json();
          if (data && data.status && data.status !== item.status) {
            item.status = data.status;
            changed = true;
          }
          if (data && data.status === "chat_started" && item.allowChatStart && item.roomCode && !item.chatAutoOpenedAt) {
            item.chatAutoOpenedAt = Date.now();
            changed = true;
            if (!autoOpenItem) autoOpenItem = item;
          }
        }
      } catch (_) {}
    }
    if (changed) saveNoteCache(items);
    renderNoteCache();
    const createdCard = $("noteCreatedCard");
    if (createdCard && !createdCard.hidden && items[0]) {
      const s = statusLabelForNote(items[0].status);
      const chip = $("noteCreatedStatus");
      if (chip) {
        chip.className = "note-status-chip " + s.cls;
        chip.textContent = s.text;
      }
    }
    syncNotePoller();

    // Auto-open paired live chatroom for sender the moment recipient escalates from Sealed Note!
    if (autoOpenItem) {
      const curPhase = (window.__ephBridge && window.__ephBridge.getPhase) ? window.__ephBridge.getPhase() : "forge";
      const alreadyHosting = st.role === "host" && st.codeClean === normalizeCode(autoOpenItem.roomCode) && (st.wsReady || st.spakeConfirmed);
      if (curPhase === "forge" && !st.spakeConfirmed && !alreadyHosting) {
        if (window.__ephBridge) {
          window.__ephBridge.setPhase("forge");
          window.__ephBridge.setMode("relay");
          if (window.__ephBridge.toast) window.__ephBridge.toast("Recipient opened live chat for your note! Connecting...");
        }
        hostRoomV4(null, autoOpenItem.roomCode);
      }
    }
  }

  async function sealNote() {
    const ta = $("noteTextIn");
    const text = ta ? ta.value.trim() : "";
    if (!text && !noteAttachedFile) {
      setNoteCreateStatus("Enter a secret message or attach a file first.", true);
      return;
    }
    const burnOnRead = $("noteBurnOnRead") ? $("noteBurnOnRead").checked : true;
    const allowChatStart = $("noteAllowChat") ? $("noteAllowChat").checked : true;
    const btn = $("noteSealBtn");
    if (btn) btn.disabled = true;
    setNoteCreateStatus("Encrypting note locally in RAM...", false);

    try {
      let attachment = null;
      if (noteAttachedFile) {
        if (noteAttachedFile.size > NOTE_MAX_FILE_BYTES) {
          throw new Error("Attachment too large (max 2.5 MB for sealed note).");
        }
        const ab = new Uint8Array(await noteAttachedFile.arrayBuffer());
        attachment = {
          name: noteAttachedFile.name || "attachment",
          mime: noteAttachedFile.type || "application/octet-stream",
          data: b64u(ab)
        };
      }
      const roomCode = allowChatStart ? randCode() : "";
      const noteKeyRaw = crypto.getRandomValues(new Uint8Array(32));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const aesKey = await importAes(noteKeyRaw);
      const payload = {
        v: 1,
        text,
        attachment,
        roomCode,
        createdAt: Date.now()
      };
      const ct = new Uint8Array(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv }, aesKey, TE.encode(JSON.stringify(payload))
      ));
      const api = getNoteApiBase();
      const res = await fetch(api + "/api/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ciphertextB64: b64u(ct),
          ivB64: b64u(iv),
          ttlMs: noteSelectedTtl,
          burnOnRead,
          allowChatStart,
          hasAttachment: Boolean(attachment),
          senderRoomCode: ""
        })
      });
      if (!res.ok) {
        const errJ = await res.json().catch(() => ({}));
        throw new Error("Relay rejected note (" + (errJ.error || res.status) + ")");
      }
      const data = await res.json();
      const base = location.href.split("#")[0].split("?")[0];
      const sigQuery = (api && api !== DEFAULT_RELAY) ? ("?signal=" + encodeURIComponent(api)) : "";
      const keyFrag = b64u(noteKeyRaw);
      try { noteKeyRaw.fill(0); } catch (_) {}
      const link = base + sigQuery + "#note=" + data.noteId + "." + keyFrag + (roomCode ? "." + roomCode : "");

      const entry = {
        noteId: data.noteId,
        ownerToken: data.ownerToken,
        expiresAt: data.expiresAt,
        burnOnRead,
        allowChatStart,
        roomCode,
        link,
        status: "sealed",
        createdAt: Date.now()
      };
      const cache = loadNoteCache();
      cache.unshift(entry);
      saveNoteCache(cache);
      renderNoteCache();
      syncNotePoller();
      lastCreatedNoteRoomCode = roomCode;

      const linkEl = $("noteCreatedLink");
      if (linkEl) linkEl.value = link;
      const chip = $("noteCreatedStatus");
      if (chip) { chip.className = "note-status-chip is-sealed"; chip.textContent = "Sealed"; }
      const expEl = $("noteCreatedExpiry");
      if (expEl) expEl.textContent = fmtRemaining(data.expiresAt);
      const openLiveBtn = $("noteOpenLiveChatBtn");
      if (openLiveBtn) openLiveBtn.hidden = !(allowChatStart && roomCode);
      const card = $("noteCreatedCard");
      if (card) card.hidden = false;
      const qrWrap = $("noteQrWrap");
      if (qrWrap && !qrWrap.hidden) drawQrTo("noteQrCanvas", link);

      if (ta) ta.value = "";
      noteAttachedFile = null;
      if ($("noteAttachLabel")) $("noteAttachLabel").textContent = "Attach photo / file (optional)";
      if ($("noteClearFileBtn")) $("noteClearFileBtn").hidden = true;
      setNoteCreateStatus("Sealed! Link saved in Active Notes cache until read or expired.", false);
    } catch (e) {
      setNoteCreateStatus(e && e.message ? e.message : "Could not seal note", true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function parseNoteHash(hashStr) {
    const h = String(hashStr || "");
    if (!h.startsWith("#note=")) return null;
    const body = h.slice(6).split("&")[0];
    const parts = body.split(".");
    if (parts.length < 2) return null;
    return {
      noteId: parts[0],
      keyB64: parts[1],
      roomCode: parts[2] ? normalizeCode(parts[2]) : ""
    };
  }

  async function escalateNoteToLiveChat(noteInfo) {
    const info = noteInfo || activeRecipientNote;
    if (!info) return;
    const code = info.roomCode;
    try {
      fetch(getNoteApiBase() + "/api/note/" + encodeURIComponent(info.noteId) + "/chat-signal", {
        method: "POST"
      }).catch(() => {});
    } catch (_) {}
    if (!code || code.length !== 6) {
      setNoteViewStatus("No paired live chat code attached to this note.", true);
      return;
    }
    if (window.__ephBridge) {
      window.__ephBridge.setPhase("forge");
      window.__ephBridge.setMode("join");
    }
    if ($("relayRoomIn")) $("relayRoomIn").value = fmtCode(code);
    await joinRoomV4();
  }

  async function openIncomingNote(hashStr) {
    const parsed = parseNoteHash(hashStr);
    if (!parsed) return false;
    activeRecipientNote = { ...parsed, meta: null };
    if (window.__ephBridge) window.__ephBridge.setPhase("note");

    const titleEl = $("noteViewTitle");
    const statusEl = $("noteViewStatus");
    const expEl = $("noteViewExpiry");
    const burnBadge = $("noteViewBurnBadge");
    const confirmBtn = $("noteConfirmReadBtn");
    const startChatBtn = $("noteStartChatBtn");
    const decCard = $("noteDecryptedCard");
    const sealedActs = $("noteSealedActions");

    if (decCard) decCard.hidden = true;
    if (sealedActs) sealedActs.hidden = false;
    if (confirmBtn) confirmBtn.disabled = true;
    if (startChatBtn) startChatBtn.hidden = !parsed.roomCode;
    setNoteViewStatus("Checking note status (non-destructive)...", false);

    try {
      const res = await fetch(getNoteApiBase() + "/api/note/" + encodeURIComponent(parsed.noteId) + "/meta", {
        cache: "no-store"
      });
      if (res.status === 404) {
        if (titleEl) titleEl.textContent = "Note Expired or Revoked";
        if (statusEl) { statusEl.className = "note-status-chip is-expired"; statusEl.textContent = "Expired"; }
        setNoteViewStatus("This note is no longer available on the relay.", true);
        return true;
      }
      const meta = await res.json();
      activeRecipientNote.meta = meta;
      if (expEl) expEl.textContent = fmtRemaining(meta.expiresAt);
      if (burnBadge) burnBadge.hidden = !meta.burnOnRead;

      if (meta.status === "read" && meta.burnOnRead) {
        if (titleEl) titleEl.textContent = "Note Already Read & Burned";
        if (statusEl) { statusEl.className = "note-status-chip is-read"; statusEl.textContent = "Already Burned"; }
        setNoteViewStatus("This note was already opened and permanently wiped.", true);
        return true;
      }

      if (statusEl) {
        const s = statusLabelForNote(meta.status);
        statusEl.className = "note-status-chip " + s.cls;
        statusEl.textContent = s.text;
      }
      if (confirmBtn) confirmBtn.disabled = false;
      if (startChatBtn) startChatBtn.hidden = !(meta.allowChatStart && parsed.roomCode);
      setNoteViewStatus(
        meta.hasAttachment
          ? "Encrypted note with attachment ready. Tap Confirm & Read to decrypt."
          : "Encrypted note ready. Preview bots cannot burn it.",
        false
      );
    } catch (_) {
      setNoteViewStatus("Could not reach relay to check note status.", true);
    }
    return true;
  }

  async function confirmAndReadActiveNote() {
    if (!activeRecipientNote) return;
    const { noteId, keyB64 } = activeRecipientNote;
    const confirmBtn = $("noteConfirmReadBtn");
    if (confirmBtn) confirmBtn.disabled = true;
    setNoteViewStatus("Fetching & decrypting in RAM...", false);

    try {
      const res = await fetch(getNoteApiBase() + "/api/note/" + encodeURIComponent(noteId) + "/consume", {
        method: "POST"
      });
      if (res.status === 410) {
        const err = await res.json().catch(() => ({}));
        setNoteViewStatus(err.error === "already_read" ? "Note was already read and burned." : "Note expired.", true);
        const statusEl = $("noteViewStatus");
        if (statusEl) { statusEl.className = "note-status-chip is-read"; statusEl.textContent = "Already Burned"; }
        return;
      }
      if (!res.ok) throw new Error("Server returned " + res.status);
      const data = await res.json();
      const rawKey = ub64u(keyB64);
      const aesKey = await importAes(rawKey);
      const pt = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: ub64u(data.ivB64) }, aesKey, ub64u(data.ciphertextB64)
      );
      try { rawKey.fill(0); } catch (_) {}
      const payload = JSON.parse(TD.decode(pt));
      if (payload.roomCode) activeRecipientNote.roomCode = normalizeCode(payload.roomCode);

      if ($("noteSealedActions")) $("noteSealedActions").hidden = true;
      if ($("noteDecryptedCard")) $("noteDecryptedCard").hidden = false;
      if ($("noteDecryptedText")) $("noteDecryptedText").textContent = String(payload.text || "");
      const burnedNotice = $("noteBurnedNotice");
      if (burnedNotice) {
        burnedNotice.textContent = data.burnedNow ? "Burned from server" : "Still active until expiry";
      }
      const statusEl = $("noteViewStatus");
      if (statusEl) {
        statusEl.className = "note-status-chip is-read";
        statusEl.textContent = data.burnedNow ? "Burned" : "Read";
      }
      const replyChatBtn = $("noteReplyChatBtn");
      if (replyChatBtn) replyChatBtn.hidden = !(data.allowChatStart && activeRecipientNote.roomCode);

      const mediaEl = $("noteDecryptedMedia");
      if (mediaEl) {
        mediaEl.textContent = "";
        if (payload.attachment && payload.attachment.data) {
          const bytes = ub64u(payload.attachment.data);
          const mime = payload.attachment.mime || "application/octet-stream";
          const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
          if (/^image\//i.test(mime)) {
            const img = document.createElement("img");
            img.src = url;
            img.alt = payload.attachment.name || "Encrypted attachment";
            mediaEl.appendChild(img);
          } else {
            const a = document.createElement("a");
            a.href = url;
            a.download = payload.attachment.name || "attachment.bin";
            a.className = "btn small";
            a.textContent = "Download " + (payload.attachment.name || "file");
            mediaEl.appendChild(a);
          }
          mediaEl.hidden = false;
        } else {
          mediaEl.hidden = true;
        }
      }
      setNoteViewStatus(
        data.burnedNow ? "Decrypted in RAM. Server copy is permanently deleted." : "Decrypted in RAM.",
        false
      );
    } catch (e) {
      setNoteViewStatus(e && e.message ? e.message : "Failed to decrypt note", true);
      if (confirmBtn) confirmBtn.disabled = false;
    }
  }

  function wireNoteUi() {
    document.querySelectorAll("[data-note-ttl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        noteSelectedTtl = Number(btn.getAttribute("data-note-ttl")) || 86400000;
        document.querySelectorAll("[data-note-ttl]").forEach((b) => {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
      });
    });

    const attachBtn = $("noteAttachBtn");
    const fileIn = $("noteFileInput");
    const clearBtn = $("noteClearFileBtn");
    if (attachBtn && fileIn) {
      attachBtn.addEventListener("click", () => fileIn.click());
      fileIn.addEventListener("change", () => {
        const f = fileIn.files && fileIn.files[0];
        fileIn.value = "";
        if (!f) return;
        noteAttachedFile = f;
        if ($("noteAttachLabel")) $("noteAttachLabel").textContent = f.name + " (" + Math.round(f.size / 1024) + " KB)";
        if (clearBtn) clearBtn.hidden = false;
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        noteAttachedFile = null;
        if ($("noteAttachLabel")) $("noteAttachLabel").textContent = "Attach photo / file (optional)";
        clearBtn.hidden = true;
      });
    }

    const sealBtn = $("noteSealBtn");
    if (sealBtn) sealBtn.addEventListener("click", sealNote);
    const copyLinkBtn = $("noteCopyLink");
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener("click", () => {
        const v = $("noteCreatedLink") ? $("noteCreatedLink").value : "";
        if (window.__ephCopyText) window.__ephCopyText(v, "Sealed note link copied", copyLinkBtn, $("noteCreatedLink"), "Seal a note first");
      });
    }
    const shareLinkBtn = $("noteShareLink");
    if (shareLinkBtn && navigator.share) {
      shareLinkBtn.hidden = false;
      shareLinkBtn.addEventListener("click", () => {
        const v = $("noteCreatedLink") ? $("noteCreatedLink").value : "";
        if (!v) return;
        if (window.__ephShareText) window.__ephShareText({ title: "Encrypted Sealed Note", url: v });
      });
    }
    const qrBtn = $("noteShowQrBtn");
    if (qrBtn) {
      qrBtn.addEventListener("click", () => {
        const wrap = $("noteQrWrap");
        const v = $("noteCreatedLink") ? $("noteCreatedLink").value : "";
        if (!wrap || !v) return;
        const opening = wrap.hidden;
        wrap.hidden = !opening;
        if (opening) drawQrTo("noteQrCanvas", v);
      });
    }
    const refreshBtn = $("noteRefreshCacheBtn");
    if (refreshBtn) refreshBtn.addEventListener("click", refreshNoteCacheStatuses);
    const openLiveBtn = $("noteOpenLiveChatBtn");
    if (openLiveBtn) {
      openLiveBtn.addEventListener("click", () => {
        if (!lastCreatedNoteRoomCode) return;
        if (window.__ephBridge) {
          window.__ephBridge.setPhase("forge");
          window.__ephBridge.setMode("relay");
        }
        hostRoomV4(null, lastCreatedNoteRoomCode);
      });
    }

    const confirmReadBtn = $("noteConfirmReadBtn");
    if (confirmReadBtn) confirmReadBtn.addEventListener("click", confirmAndReadActiveNote);
    const startChatBtn = $("noteStartChatBtn");
    if (startChatBtn) startChatBtn.addEventListener("click", () => escalateNoteToLiveChat(activeRecipientNote));
    const replyChatBtn = $("noteReplyChatBtn");
    if (replyChatBtn) replyChatBtn.addEventListener("click", () => escalateNoteToLiveChat(activeRecipientNote));
    const copyDecBtn = $("noteCopyDecryptedBtn");
    if (copyDecBtn) {
      copyDecBtn.addEventListener("click", () => {
        const v = $("noteDecryptedText") ? $("noteDecryptedText").textContent : "";
        if (window.__ephCopyText) window.__ephCopyText(v, "Note text copied", copyDecBtn, $("noteDecryptedText"), "Nothing to copy");
      });
    }
    const backHomeBtn = $("noteBackHomeBtn");
    if (backHomeBtn) {
      backHomeBtn.addEventListener("click", () => {
        try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
        if (window.__ephBridge) {
          window.__ephBridge.setPhase("forge");
          window.__ephBridge.setMode("note");
        }
        renderNoteCache();
      });
    }

    renderNoteCache();
    syncNotePoller();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshNoteCacheStatuses();
    });
    window.addEventListener("pageshow", () => refreshNoteCacheStatuses());
    window.addEventListener("focus", () => refreshNoteCacheStatuses());
    window.EPH_NOTE = {
      sealNote,
      openIncomingNote,
      confirmAndReadActiveNote,
      escalateNoteToLiveChat,
      refreshNoteCacheStatuses,
      loadNoteCache,
      parseNoteHash
    };

    if ((location.hash || "").startsWith("#note=")) {
      openIncomingNote(location.hash);
    }
    window.addEventListener("hashchange", () => {
      if ((location.hash || "").startsWith("#note=")) openIncomingNote(location.hash);
    });
  }

  async function bootV4() {
    if (window.EPH_WASM) await window.EPH_WASM.init("./wasm/eph_frame.wasm");
    updateWasmBadge();
    wireV4Ui();
    wireNoteUi();
    window.EPH_V4 = {
      state: st,
      hostRoomV4,
      joinRoomV4,
      reconnectWs: resumeActiveRoomIfNeeded,
      parseInviteFromLocation,
      triggerNuke: sendNukeOverRelay,
      triggerLock: sendLockOverRelay,
      buildShareLink
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootV4);
  } else {
    bootV4();
  }
})();

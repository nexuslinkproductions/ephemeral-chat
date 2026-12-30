/* Ephemeral Chat v4 Interactive WS Relay + SPAKE2+ + WASM Transport Controller.
 * Zero disk writes (RAM only). Plugs cleanly into window.__ephBridge so Live Chat UI
 * (text, chunked E2EE files/photos, voice notes, TTL auto-burn, typing, lock, burn, QR)
 * works identically in both Direct Code (v3) and Relay Room (v4) modes with zero split-brain.
 */
(function () {
  "use strict";

  const TE = new TextEncoder();
  const TD = new TextDecoder();
  const Z32 = new Uint8Array(32);
  const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const DEFAULT_RELAY = "https://ephemeral-relay.aleksbusiness1.workers.dev";

  const st = {
    ws: null,
    wsReady: false,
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
    _hostKeysPending: null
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
    return clean.slice(0, 3) + "-" + clean.slice(3);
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

  function setStatus(text, isErr) {
    const ids = st.role === "host" ? ["relayHostState", "v4SpakeStatus"] : ["relayJoinState", "v4SpakeStatus"];
    ids.forEach((id) => {
      const el = $(id);
      if (el) {
        el.textContent = text;
        el.classList.toggle("err", Boolean(isErr));
      }
    });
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
      : (st.dcOpen ? "P2P Direct" : (st.wsReady ? "E2EE Relay" : "Offline"));
    window.__ephBridge.updateV4Status({
      peerOnline: st.peerOnline || st.dcOpen,
      transportLabel,
      locked: st.locked
    });
  }

  async function buildEncryptedLink() {
    const base = location.href.split("#")[0].split("?")[0];
    const relay = st.relayHttp || DEFAULT_RELAY;
    if (st.codeClean) {
      const linkKey = crypto.getRandomValues(new Uint8Array(32));
      const payload = { c: st.codeClean, r: relay, t: Date.now() };
      const env = await sealJsonEnv(linkKey, payload);
      return base + "#link=" + b64u(linkKey) + "." + env.iv + "." + env.ct;
    }
    if (st.slot && st.wrapBytes) {
      return base + "?signal=" + encodeURIComponent(relay) + "#slot=" + st.slot + "." + b64u(st.wrapBytes);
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
    const sig = encodeURIComponent(st.relayHttp || DEFAULT_RELAY);
    if (st.codeClean) return base + "?signal=" + sig + "#code=" + st.codeClean;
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
        throw new Error("No live transport connected");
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

  function cleanupTransport() {
    try { if (st.dc) st.dc.close(); } catch (_) {}
    try { if (st.pc) st.pc.close(); } catch (_) {}
    try { if (st.ws) st.ws.close(); } catch (_) {}
    if (st.sessionKey) { try { st.sessionKey.fill(0); } catch (_) {} }
    if (st.wrapBytes) { try { st.wrapBytes.fill(0); } catch (_) {} }
    st.ws = null;
    st.wsReady = false;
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
    st._lastEncryptedLink = "";
    st.sendChain = Promise.resolve();
  }

  function setupPeerConnection() {
    if (st.pc) return;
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
    const bindDc = (dc) => {
      st.dc = dc;
      dc.onopen = () => { st.dcOpen = true; syncBridgeStatus(); };
      dc.onclose = () => { st.dcOpen = false; syncBridgeStatus(); };
      dc.onmessage = (ev) => {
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

  async function maybeSendRtcOffer() {
    if (st.role !== "host" || st.offerSent || !st.peerOnline) return;
    setupPeerConnection();
    if (!st.pc) return;
    st.offerSent = true;
    try {
      const off = await st.pc.createOffer();
      await st.pc.setLocalDescription(off);
      const env = await sealJsonEnv(st.wrapBytes, { type: "offer", sdp: off.sdp });
      wsSend({ type: "signal", envelope: env });
    } catch (_) {}
  }

  async function startSpakeRound() {
    if (!window.EPH_SPAKE2P) return;
    if (st.role === "peer" && st.codeClean) {
      st.spakeRole = await window.EPH_SPAKE2P.startProver(st.codeClean, st.slot);
      wsSend({ type: "spake", step: "p1", payload: { share: st.spakeRole.shareHex } });
      setStatus("SPAKE2+ round 1 sent...", false);
    } else if (st.role === "host" && st.codeClean) {
      st.spakeRole = await window.EPH_SPAKE2P.startVerifier(st.codeClean, st.slot);
    }
  }

  function sendLockOverRelay() {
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
    st.sessionKey = keys.sessionKey;
    st.sasHex = keys.sasHex;
    st.spakeConfirmed = true;
    st.peerOnline = true;
    const fp = window.EPH_WASM ? window.EPH_WASM.simdFoldHex(TE.encode(keys.sasHex)) : keys.sasHex.slice(0, 8);
    const badge = $("drawerSuite");
    if (badge) badge.textContent = "SPAKE2+ P-256 / EPH4 FP " + fp;
    setStatus("SPAKE2+ verified. FP " + fp, false);

    if (window.__ephBridge) {
      await window.__ephBridge.attachV4Transport({
        mode: "v4",
        role: st.role,
        peerOnline: true,
        sasHex: keys.sasHex,
        transportLabel: st.dcOpen ? "P2P Direct" : "E2EE Relay",
        sendObj: (obj, frameType, ttlSec) => sendPayload(frameType || 1, ttlSec || 0, obj),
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
    maybeSendRtcOffer();
  }

  async function handleWsMessage(msg) {
    if (msg.type === "joined") {
      st.wsReady = true;
      st.roomToken = msg.token || "";
      if (Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
        st.iceServers = msg.iceServers;
      }
      st.peerOnline = (msg.peers || 1) >= 2;
      if (st.role === "host") {
        setStatus("Link ready. Waiting for peer to open...", false);
        await startSpakeRound();
      } else {
        setStatus("Joined room. Running SPAKE2+ handshake...", false);
        await startSpakeRound();
      }
      syncBridgeStatus();
    } else if (msg.type === "peer-joined") {
      st.peerOnline = true;
      syncBridgeStatus();
      maybeSendRtcOffer();
    } else if (msg.type === "peer-left") {
      st.peerOnline = false;
      if (window.__ephBridge && st.spakeConfirmed) {
        window.__ephBridge.updateV4Status({ peerOnline: false, peerTyping: false });
      }
    } else if (msg.type === "spake") {
      if (!window.EPH_SPAKE2P) return;
      if (msg.step === "p1" && st.role === "host") {
        if (!st.spakeRole) st.spakeRole = await window.EPH_SPAKE2P.startVerifier(st.codeClean, st.slot);
        try {
          const keys = await st.spakeRole.finish(msg.payload.share);
          wsSend({
            type: "spake",
            step: "p2",
            payload: { share: st.spakeRole.shareHex, confirm: window.EPH_SPAKE2P.toHex(keys.confirmB) }
          });
          st._hostKeysPending = keys;
        } catch (_) {
          setStatus("SPAKE2+ mismatch rejected.", true);
        }
      } else if (msg.step === "p2" && st.role === "peer" && st.spakeRole) {
        try {
          const keys = await st.spakeRole.finish(msg.payload.share);
          const peerB = window.EPH_SPAKE2P.fromHex(msg.payload.confirm);
          if (!window.EPH_SPAKE2P.ctEq(keys.confirmB, peerB)) {
            setStatus("Room code mismatch! Handshake rejected.", true);
            return;
          }
          wsSend({
            type: "spake",
            step: "confirm",
            payload: { confirm: window.EPH_SPAKE2P.toHex(keys.confirmA) }
          });
          await finalizeWithSessionKey(keys);
        } catch (_) {
          setStatus("Room code mismatch! Handshake rejected.", true);
        }
      } else if (msg.step === "confirm" && st.role === "host" && st._hostKeysPending) {
        const peerA = window.EPH_SPAKE2P.fromHex(msg.payload.confirm);
        if (!window.EPH_SPAKE2P.ctEq(st._hostKeysPending.confirmA, peerA)) {
          setStatus("Peer failed SPAKE2+ confirmation.", true);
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
        if (sdpObj.type === "offer" && st.role === "peer" && !st.answerSent) {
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
      setStatus("Relay error: " + String(msg.error || "unknown"), true);
    }
  }

  function connectWs(urls) {
    if (st.ws) { try { st.ws.close(); } catch (_) {} }
    st.relayHttp = urls.http;
    st.relayWs = urls.ws;
    const wsUrl = st.slot ? urls.ws + "?room=" + encodeURIComponent(st.slot) : urls.ws;
    const ws = new WebSocket(wsUrl);
    st.ws = ws;
    ws.onopen = () => {
      st.wsReady = true;
      wsSend({ type: "join", room: st.slot, role: st.role });
    };
    ws.onmessage = (ev) => {
      try { handleWsMessage(JSON.parse(ev.data)); } catch (_) {}
    };
    ws.onclose = () => {
      st.wsReady = false;
      syncBridgeStatus();
    };
    ws.onerror = () => {
      setStatus("Could not reach WS relay " + urls.ws, true);
    };
  }

  async function hostRoomV4(ev) {
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    try {
      cleanupTransport();
      st.nuked = false; st.locked = false;
      st.role = "host";
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl")) $("relayUrl").value = urls.http;
      const mat = await deriveRoomMat(randCode());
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
      setStatus("Connecting to zero-disk relay...", false);
      connectWs(urls);
    } catch (e) {
      setStatus(e && e.message ? e.message : "Failed to create room", true);
    }
  }

  async function joinRoomV4(ev) {
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    try {
      cleanupTransport();
      st.nuked = false; st.locked = false;
      st.role = "peer";
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl")) $("relayUrl").value = urls.http;
      const codeVal = $("relayRoomIn") ? $("relayRoomIn").value : "";
      const mat = await deriveRoomMat(codeVal);
      st.codeClean = mat.clean;
      st.slot = mat.slot;
      st.wrapBytes = mat.wrapBytes;
      setStatus("Connecting to zero-disk relay...", false);
      connectWs(urls);
    } catch (e) {
      setStatus(e && e.message ? e.message : "Failed to join room", true);
    }
  }

  function wireV4Ui() {
    const rc = $("relayCreate");
    if (rc) rc.addEventListener("click", hostRoomV4, true);
    const rj = $("relayJoin");
    if (rj) rj.addEventListener("click", joinRoomV4, true);

    const qs = new URLSearchParams(location.search);
    const sig = qs.get("signal") || qs.get("relay");
    if ($("relayUrl")) {
      if (sig) $("relayUrl").value = sig.trim();
      else if (!$("relayUrl").value.trim()) $("relayUrl").value = DEFAULT_RELAY;
    }

    const hash = location.hash || "";
    if (hash.startsWith("#link=")) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
      openEncryptedLink(hash).then((parsed) => {
        if (!parsed || normalizeCode(parsed.code).length !== 6) {
          setStatus("Encrypted invite link could not be opened.", true);
          return;
        }
        if ($("relayUrl")) $("relayUrl").value = parsed.relay;
        if ($("relayRoomIn")) $("relayRoomIn").value = parsed.code;
        if (window.__ephBridge) {
          window.__ephBridge.setMode("join");
        }
        joinRoomV4();
      }).catch(() => {
        setStatus("Encrypted invite link could not be opened.", true);
      });
    } else if (hash.startsWith("#code=")) {
      const c = hash.slice(6).split("&")[0];
      if ($("relayRoomIn")) $("relayRoomIn").value = c;
      if (window.__ephBridge) {
        window.__ephBridge.setMode("join");
      }
      try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
      if (normalizeCode(c).length === 6) {
        joinRoomV4();
      }
    } else if (sig && window.__ephBridge && !hash) {
      window.__ephBridge.setMode("relay");
    }
  }

  async function bootV4() {
    if (window.EPH_WASM) await window.EPH_WASM.init("./wasm/eph_frame.wasm");
    updateWasmBadge();
    wireV4Ui();
    window.EPH_V4 = {
      state: st,
      hostRoomV4,
      joinRoomV4,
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

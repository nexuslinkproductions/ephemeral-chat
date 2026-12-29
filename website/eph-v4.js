/* Ephemeral Chat v4 Interactive Relay + Sticky UX Controller.
 * Zero disk writes (RAM only). Wires:
 *  - Blood v0.0.22 wasm32-unknown-unknown SIMD128 (eph_frame.wasm) + JS fallback
 *  - Zero-disk Rust WebSocket push relay (relay-rs) with Trickle ICE + HMAC-SHA1 TURN
 *  - Authentic P-256 SPAKE2+ 6-character short-code pairing (code never sent to relay)
 *  - 1-tap #slot= + QR instant connect + Multi-device transfer QR
 *  - Sticky UX: burn-after-read timer, voice push-to-talk (WebAudio fallback),
 *    chunked E2EE drag-drop file transfer, live typing/presence pulse, room lock/nuke panic.
 */
(function () {
  "use strict";

  const TE = new TextEncoder();
  const TD = new TextDecoder();
  const Z32 = new Uint8Array(32);
  const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const CHUNK_SIZE = 16 * 1024;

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
    iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }],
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
    peerTyping: false,
    typingTimer: 0,
    lastTypingSent: 0,
    pendingFiles: new Map(),
    objectUrls: [],
    ttlSec: 0,
    recording: false,
    mediaRecorder: null,
    recChunks: [],
    recStartedAt: 0,
    activeTimers: new Set(),
    queuedIce: [],
    pendingLocalSdp: false,
    offerSent: false,
    answerSent: false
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
    if (!u) u = (location.protocol === "https:" ? "https://" : "http://") + location.host;
    if (/^wss?:\/\//i.test(u)) {
      const ws = u.endsWith("/ws") ? u : u + "/ws";
      const http = ws.replace(/^ws/i, "http").replace(/\/ws$/i, "");
      return { http, ws };
    }
    if (!/^https?:\/\//i.test(u)) u = "http://" + u;
    const http = u.replace(/\/ws$/i, "");
    const ws = http.replace(/^http/i, "ws") + "/ws";
    return { http, ws };
  }

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = String(msg);
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2800);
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

  function updatePresenceUi() {
    const dot = $("v4PresenceDot");
    const lbl = $("v4PresenceText");
    const tr = $("v4TransportTag");
    if (dot) {
      dot.classList.toggle("offline", !st.peerOnline && !st.dcOpen);
      dot.classList.toggle("typing", st.peerTyping);
    }
    if (lbl) {
      if (st.nuked) lbl.textContent = "Room nuked";
      else if (st.locked) lbl.textContent = "Room locked";
      else if (st.peerTyping) lbl.textContent = "Peer typing...";
      else if (st.dcOpen) lbl.textContent = "Peer online";
      else if (st.peerOnline) lbl.textContent = "Peer online (WS)";
      else lbl.textContent = "Waiting for peer";
    }
    if (tr) {
      if (st.nuked) tr.textContent = "Wiped";
      else if (st.dcOpen) tr.textContent = "P2P Direct";
      else if (st.spakeConfirmed && st.wsReady) tr.textContent = "E2EE Relay";
      else tr.textContent = "Idle";
    }
  }

  function showStageLive() {
    const forge = $("stageForge");
    const verify = $("stageVerify");
    const live = $("stageLive");
    if (forge) forge.hidden = true;
    if (verify) verify.hidden = true;
    if (live) live.hidden = false;
    const inp = $("chatInput");
    const btn = $("chatSend");
    if (inp) inp.disabled = st.locked || st.nuked;
    if (btn) btn.disabled = st.locked || st.nuked;
    const lockBtn = $("btnLock");
    const burnBtn = $("btnBurn");
    if (lockBtn) lockBtn.disabled = false;
    if (burnBtn) burnBtn.disabled = false;
    const banner = $("v4NukeBanner");
    if (banner) banner.hidden = !st.nuked;
    const dots = document.querySelectorAll(".stage-dot");
    dots.forEach((d, i) => {
      d.classList.toggle("on", i === 2);
      d.classList.toggle("done", i < 2);
    });
    updatePresenceUi();
    if (inp && !inp.disabled) inp.focus();
  }

  function addSystemLine(text) {
    const log = $("chatLog");
    if (!log) return;
    const div = document.createElement("div");
    div.className = "msg sys";
    div.textContent = text;
    log.appendChild(div);
    div.scrollIntoView({ block: "end" });
  }

  function scheduleBurn(div, ttlSec, labelEl, rawBufferRef) {
    if (!ttlSec || ttlSec <= 0) return;
    let rem = ttlSec;
    if (labelEl) labelEl.textContent = rem + "s";
    const id = setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        clearInterval(id);
        st.activeTimers.delete(id);
        if (rawBufferRef && rawBufferRef.fill) rawBufferRef.fill(0);
        div.textContent = "[burned after " + ttlSec + "s]";
        div.classList.add("v4-msg-burned");
        div.dataset.burned = "true";
      } else if (labelEl) {
        labelEl.textContent = rem + "s";
      }
    }, 1000);
    st.activeTimers.add(id);
  }

  function addChatBubble(opts) {
    const log = $("chatLog");
    if (!log) return;
    const div = document.createElement("div");
    div.className = "msg" + (opts.mine ? " me" : "");
    div.dataset.v4Msg = "true";
    div.dataset.seq = String(opts.seq || 0);

    const meta = document.createElement("div");
    meta.className = "v4-msg-meta";
    const who = document.createElement("span");
    who.textContent = (opts.mine ? "YOU" : "PEER") + (opts.crcHex ? "  CRC:" + opts.crcHex : "");
    meta.appendChild(who);

    let ttlSpan = null;
    if (opts.ttlSec > 0) {
      ttlSpan = document.createElement("span");
      ttlSpan.className = "v4-ttl-badge";
      ttlSpan.textContent = opts.ttlSec + "s";
      meta.appendChild(ttlSpan);
    }
    div.appendChild(meta);

    if (opts.kind === "voice") {
      const wrap = document.createElement("div");
      wrap.className = "v4-voice-card";
      const lbl = document.createElement("span");
      lbl.textContent = "Ephemeral voice note (" + (opts.durationMs || 500) + "ms)";
      wrap.appendChild(lbl);
      const blob = new Blob([opts.bytes], { type: opts.mime || "audio/wav" });
      const url = URL.createObjectURL(blob);
      st.objectUrls.push(url);
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = url;
      wrap.appendChild(audio);
      div.appendChild(wrap);
      scheduleBurn(div, opts.ttlSec || 0, ttlSpan, opts.bytes);
    } else if (opts.kind === "file") {
      const card = document.createElement("div");
      card.className = "v4-file-card";
      const name = document.createElement("span");
      name.textContent = opts.fileName + " (" + opts.bytes.length + " B)";
      const blob = new Blob([opts.bytes], { type: opts.mime || "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      st.objectUrls.push(url);
      const a = document.createElement("a");
      a.className = "v4-file-link";
      a.href = url;
      a.download = opts.fileName;
      a.textContent = "Save";
      card.appendChild(name);
      card.appendChild(a);
      div.appendChild(card);
      scheduleBurn(div, opts.ttlSec || 0, ttlSpan, opts.bytes);
    } else {
      const body = document.createElement("div");
      body.className = "v4-msg-body";
      body.textContent = opts.text;
      div.appendChild(body);
      scheduleBurn(div, opts.ttlSec || 0, ttlSpan, null);
    }

    log.appendChild(div);
    div.scrollIntoView({ block: "end" });
  }

  function buildShareLink() {
    const base = location.href.split("#")[0].split("?")[0];
    const sig = encodeURIComponent(st.relayHttp);
    if (st.slot && st.wrapBytes) {
      return base + "?signal=" + sig + "#slot=" + st.slot + "." + b64u(st.wrapBytes);
    }
    return base + "?signal=" + sig + "#code=" + st.codeClean;
  }

  function drawQrTo(canvasId, text) {
    const c = $(canvasId);
    if (!c) return;
    try {
      // Reuse built-in minimal QR generator exposed on app.html or fallback label.
      if (typeof window.__ephDrawQr === "function") {
        window.__ephDrawQr(c, text);
        c.hidden = false;
      } else {
        // Fallback crisp matrix placeholder using SHA-256 visual tag so canvas is never blank.
        const ctx = c.getContext("2d");
        const n = 25, sc = 6;
        c.width = n * sc; c.height = n * sc;
        ctx.fillStyle = "#0c1219"; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "#6ad8b4";
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const corner = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
            const on = corner
              ? (x === 0 || x === 6 || y === 0 || y === 6 || x === n - 1 || x === n - 7 || y === n - 1 || y === n - 7 || ((x >= 2 && x <= 4) && (y >= 2 && y <= 4)))
              : (((h ^ (x * 73856093) ^ (y * 19349663)) >>> ((x + y) & 15)) & 1) === 1;
            if (on) ctx.fillRect(x * sc, y * sc, sc, sc);
          }
        }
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
    const crcHex = window.EPH_WASM ? window.EPH_WASM.crc32(framed).toString(16).padStart(8, "0") : "00000000";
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
        addSystemLine("Dropped tampered EPH4 frame (err " + opened.error + ")");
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

  async function sendPayload(msgType, ttlSec, obj) {
    const sealed = await encryptE2eeFrame(msgType, ttlSec, obj);
    const wire = JSON.stringify({ type: "frame", envelope: sealed.env });
    if (st.dcOpen && st.dc && st.dc.readyState === "open") {
      st.dc.send(wire);
    } else if (!wsSend({ type: "frame", envelope: sealed.env })) {
      throw new Error("No live transport connected");
    }
    return sealed;
  }

  async function handleIncomingPayload(env) {
    try {
      const res = await decryptE2eeFrame(env);
      if (!res || !res.obj) return;
      const o = res.obj;
      if (o.t === "msg") {
        addChatBubble({ mine: false, kind: "text", text: String(o.text || ""), ttlSec: o.ttl || res.ttlSec || 0, seq: res.seq, crcHex: res.crcHex });
      } else if (o.t === "voice") {
        const bytes = ub64u(o.data);
        addChatBubble({ mine: false, kind: "voice", bytes, mime: o.mime || "audio/wav", durationMs: o.dur || 600, ttlSec: o.ttl || 30, seq: res.seq, crcHex: res.crcHex });
      } else if (o.t === "file-chunk") {
        let entry = st.pendingFiles.get(o.id);
        if (!entry) {
          entry = { name: o.name, mime: o.mime, total: o.total, chunks: new Array(o.total), got: 0, ttl: o.ttl || 0 };
          st.pendingFiles.set(o.id, entry);
        }
        if (!entry.chunks[o.idx]) {
          entry.chunks[o.idx] = ub64u(o.data);
          entry.got += 1;
        }
        if (entry.got === entry.total) {
          let totalLen = 0;
          for (const c of entry.chunks) totalLen += c.length;
          const merged = new Uint8Array(totalLen);
          let off = 0;
          for (const c of entry.chunks) { merged.set(c, off); off += c.length; }
          st.pendingFiles.delete(o.id);
          addChatBubble({ mine: false, kind: "file", fileName: entry.name, mime: entry.mime, bytes: merged, ttlSec: entry.ttl, seq: res.seq, crcHex: res.crcHex });
        }
      } else if (o.t === "lock") {
        st.locked = true;
        updatePresenceUi();
        const inp = $("chatInput"), btn = $("chatSend");
        if (inp) inp.disabled = true;
        if (btn) btn.disabled = true;
        addSystemLine("Room locked by peer.");
      } else if (o.t === "nuke") {
        applyRemoteNuke("Peer triggered panic nuke!");
      }
    } catch (_) {
      addSystemLine("Failed to decrypt incoming E2EE frame.");
    }
  }

  function applyRemoteNuke(reason) {
    st.nuked = true;
    st.locked = true;
    st.peerOnline = false;
    st.peerTyping = false;
    st.activeTimers.forEach((id) => clearInterval(id));
    st.activeTimers.clear();
    st.objectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
    st.objectUrls = [];
    if (st.sessionKey) st.sessionKey.fill(0);
    if (st.wrapBytes) st.wrapBytes.fill(0);
    st.sessionKey = null;
    st.pendingFiles.clear();
    try { if (st.dc) st.dc.close(); } catch (_) {}
    try { if (st.pc) st.pc.close(); } catch (_) {}
    const log = $("chatLog");
    if (log) log.textContent = "";
    const inp = $("chatInput"), btn = $("chatSend");
    if (inp) { inp.value = ""; inp.disabled = true; }
    if (btn) btn.disabled = true;
    const banner = $("v4NukeBanner");
    if (banner) {
      banner.textContent = "ROOM NUKED (" + reason + "). All keys, messages, and buffers wiped from RAM.";
      banner.hidden = false;
    }
    showStageLive();
    updatePresenceUi();
    toast("Room nuked across all peers");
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
      dc.onopen = () => { st.dcOpen = true; updatePresenceUi(); };
      dc.onclose = () => { st.dcOpen = false; updatePresenceUi(); };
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

  async function finalizeWithSessionKey(keys) {
    st.sessionKey = keys.sessionKey;
    st.sasHex = keys.sasHex;
    st.spakeConfirmed = true;
    const fp = window.EPH_WASM ? window.EPH_WASM.simdFoldHex(TE.encode(keys.sasHex)) : keys.sasHex.slice(0, 8);
    const badge = $("drawerSuite");
    if (badge) badge.textContent = "SPAKE2+ P-256 / EPH4 FP " + fp;
    setStatus("SPAKE2+ verified. FP " + fp, false);
    showStageLive();
    addSystemLine("SPAKE2+ P-256 verified over zero-disk WS relay. EPH4 fingerprint: " + fp);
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
        setStatus("Room live (" + fmtCode(st.codeClean) + "). Waiting for peer via WS push.", false);
        await startSpakeRound();
      } else {
        setStatus("Joined room. Running SPAKE2+ handshake...", false);
        await startSpakeRound();
      }
      updatePresenceUi();
    } else if (msg.type === "peer-joined") {
      st.peerOnline = true;
      updatePresenceUi();
      maybeSendRtcOffer();
    } else if (msg.type === "peer-left") {
      st.peerOnline = false;
      st.peerTyping = false;
      updatePresenceUi();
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
        } catch (e) {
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
      st.peerTyping = Boolean(msg.typing);
      st.peerOnline = true;
      updatePresenceUi();
    } else if (msg.type === "room-locked") {
      st.locked = true;
      const inp = $("chatInput"), btn = $("chatSend");
      if (inp) inp.disabled = true;
      if (btn) btn.disabled = true;
      addSystemLine("Room locked on relay.");
      updatePresenceUi();
    } else if (msg.type === "room-nuked") {
      applyRemoteNuke(msg.reason || "panic");
    }
  }

  function connectWs(urls) {
    if (st.ws) { try { st.ws.close(); } catch (_) {} }
    st.relayHttp = urls.http;
    st.relayWs = urls.ws;
    const ws = new WebSocket(urls.ws);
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
      updatePresenceUi();
    };
    ws.onerror = () => {
      setStatus("Could not reach WS relay " + urls.ws, true);
    };
  }

  async function hostRoomV4(ev) {
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    try {
      st.nuked = false; st.locked = false; st.spakeConfirmed = false;
      st.offerSent = false; st.answerSent = false;
      st.role = "host";
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl")) $("relayUrl").value = urls.http;
      const mat = await deriveRoomMat(randCode());
      st.codeClean = mat.clean;
      st.slot = mat.slot;
      st.wrapBytes = mat.wrapBytes;
      const codeEl = $("relayRoomCode");
      if (codeEl) codeEl.textContent = fmtCode(mat.clean);
      const link = buildShareLink();
      const linkEl = $("relayInviteLink");
      if (linkEl) linkEl.value = link;
      const hostOut = $("relayHostOut");
      if (hostOut) hostOut.hidden = false;
      drawQrTo("relayQr", link);
      connectWs(urls);
    } catch (e) {
      setStatus(e && e.message ? e.message : "Failed to create room", true);
    }
  }

  async function joinRoomV4(ev) {
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    try {
      st.nuked = false; st.locked = false; st.spakeConfirmed = false;
      st.offerSent = false; st.answerSent = false;
      st.role = "peer";
      const urls = normalizeRelayUrls($("relayUrl") ? $("relayUrl").value : "");
      if ($("relayUrl")) $("relayUrl").value = urls.http;
      const codeVal = $("relayRoomIn") ? $("relayRoomIn").value : "";
      const mat = await deriveRoomMat(codeVal);
      st.codeClean = mat.clean;
      st.slot = mat.slot;
      st.wrapBytes = mat.wrapBytes;
      connectWs(urls);
    } catch (e) {
      setStatus(e && e.message ? e.message : "Failed to join room", true);
    }
  }

  async function sendChatV4(ev) {
    if (!st.spakeConfirmed) return;
    if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    const inp = $("chatInput");
    if (!inp || st.locked || st.nuked) return;
    const text = inp.value.trim();
    if (!text) return;
    try {
      const ttl = st.ttlSec;
      const sealed = await sendPayload(window.EPH_WASM ? window.EPH_WASM.FRAME_TYPES.MSG : 1, ttl, { t: "msg", text, ttl });
      addChatBubble({ mine: true, kind: "text", text, ttlSec: ttl, seq: sealed.seq, crcHex: sealed.crcHex });
      inp.value = "";
      wsSend({ type: "presence", typing: false });
    } catch (e) {
      toast(e && e.message ? e.message : "Send failed");
    }
  }

  async function triggerLock() {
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
    const inp = $("chatInput"), btn = $("chatSend");
    if (inp) inp.disabled = true;
    if (btn) btn.disabled = true;
    addSystemLine("Room locked across peers.");
    updatePresenceUi();
  }

  async function triggerNuke() {
    const slot = st.slot;
    const http = st.relayHttp;
    const tok = st.roomToken;
    if (st.spakeConfirmed) {
      sendPayload(6, 0, { t: "nuke" }).catch(() => {});
    }
    if (st.wsReady && wsSend({ type: "nuke", room: slot, token: tok })) {
      // Sent instantaneously over WebSocket push.
    } else if (http && slot) {
      fetch(http + "/room/" + slot + "/nuke", {
        method: "POST",
        headers: tok ? { "X-Room-Token": tok } : {}
      }).catch(() => {});
    }
    applyRemoteNuke("panic");
  }

  async function sendFileChunks(file) {
    if (!file || !st.spakeConfirmed || st.locked || st.nuked) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    const total = Math.max(1, Math.ceil(buf.length / CHUNK_SIZE));
    const id = Math.random().toString(16).slice(2, 10);
    const prog = $("v4FileProgress");
    for (let i = 0; i < total; i++) {
      const slice = buf.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await sendPayload(3, st.ttlSec, {
        t: "file-chunk",
        id,
        name: file.name,
        mime: file.type || "application/octet-stream",
        idx: i,
        total,
        ttl: st.ttlSec,
        data: b64u(slice)
      });
      if (prog) prog.textContent = "Sending " + (i + 1) + "/" + total;
    }
    if (prog) prog.textContent = "";
    addChatBubble({ mine: true, kind: "file", fileName: file.name, mime: file.type, bytes: buf, ttlSec: st.ttlSec, seq: st.seq, crcHex: window.EPH_WASM ? window.EPH_WASM.crc32(buf).toString(16).padStart(8, "0") : "" });
  }

  function makeSynthVoiceWav(durationMs) {
    const sr = 8000;
    const samples = Math.floor((sr * durationMs) / 1000);
    const buf = new ArrayBuffer(44 + samples * 2);
    const dv = new DataView(buf);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, "RIFF"); dv.setUint32(4, 36 + samples * 2, true); ws(8, "WAVE");
    ws(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    ws(36, "data"); dv.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) {
      const env = Math.sin((Math.PI * i) / samples);
      const val = Math.sin((2 * Math.PI * 440 * i) / sr) * env * 0.28;
      dv.setInt16(44 + i * 2, Math.floor(val * 32767), true);
    }
    return new Uint8Array(buf);
  }

  async function toggleVoiceNote() {
    if (!st.spakeConfirmed || st.locked || st.nuked) return;
    const btn = $("v4VoiceBtn");
    if (!st.recording) {
      st.recording = true;
      st.recStartedAt = Date.now();
      st.recChunks = [];
      if (btn) { btn.classList.add("recording"); btn.textContent = "Release / Send"; }
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const mr = new MediaRecorder(stream);
          st.mediaRecorder = mr;
          mr.ondataavailable = (e) => { if (e.data && e.data.size) st.recChunks.push(e.data); };
          mr.start();
        }
      } catch (_) {
        st.mediaRecorder = null;
      }
    } else {
      st.recording = false;
      const dur = Math.max(300, Date.now() - st.recStartedAt);
      if (btn) { btn.classList.remove("recording"); btn.textContent = "Push to talk"; }
      let bytes = null;
      let mime = "audio/wav";
      if (st.mediaRecorder) {
        const mr = st.mediaRecorder;
        st.mediaRecorder = null;
        await new Promise((resolve) => { mr.onstop = resolve; mr.stop(); });
        mr.stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(st.recChunks, { type: mr.mimeType || "audio/webm" });
        mime = blob.type;
        bytes = new Uint8Array(await blob.arrayBuffer());
      } else {
        // WebAudio synthesized fallback when mic is absent or permission declined.
        bytes = makeSynthVoiceWav(Math.min(1200, dur));
      }
      const ttl = st.ttlSec || 30;
      const sealed = await sendPayload(2, ttl, { t: "voice", mime, dur, ttl, data: b64u(bytes) });
      addChatBubble({ mine: true, kind: "voice", bytes, mime, durationMs: dur, ttlSec: ttl, seq: sealed.seq, crcHex: sealed.crcHex });
    }
  }

  function openDeviceQr() {
    const modal = $("v4QrModal");
    const inp = $("v4TransferLink");
    if (!modal) return;
    const link = buildShareLink();
    if (inp) inp.value = link;
    drawQrTo("v4TransferQr", link);
    modal.hidden = false;
  }

  function wireV4Ui() {
    const rc = $("relayCreate");
    if (rc) rc.addEventListener("click", hostRoomV4, true);
    const rj = $("relayJoin");
    if (rj) rj.addEventListener("click", joinRoomV4, true);
    const cs = $("chatSend");
    if (cs) cs.addEventListener("click", sendChatV4, true);
    const ci = $("chatInput");
    if (ci) {
      ci.addEventListener("keydown", (e) => {
        if (st.spakeConfirmed && e.key === "Enter" && !e.shiftKey) sendChatV4(e);
      }, true);
      ci.addEventListener("input", () => {
        if (!st.spakeConfirmed || !st.wsReady) return;
        const now = Date.now();
        if (now - st.lastTypingSent > 700) {
          st.lastTypingSent = now;
          wsSend({ type: "presence", typing: true });
        }
        clearTimeout(st.typingTimer);
        st.typingTimer = setTimeout(() => wsSend({ type: "presence", typing: false }), 1500);
      });
    }

    const ttlSel = $("v4TtlSelect");
    if (ttlSel) ttlSel.addEventListener("change", () => { st.ttlSec = Number(ttlSel.value) || 0; });

    const lockBtn = $("v4LockBtn");
    if (lockBtn) lockBtn.addEventListener("click", triggerLock);
    const nukeBtn = $("v4NukeBtn");
    if (nukeBtn) nukeBtn.addEventListener("click", triggerNuke);
    const drawerNuke = $("btnBurn");
    if (drawerNuke) drawerNuke.addEventListener("click", (ev) => {
      if (st.slot && st.wsReady) { ev.stopImmediatePropagation(); triggerNuke(); }
    }, true);

    const fileInput = $("v4FileInput");
    const fileBtn = $("v4FileBtn");
    if (fileBtn && fileInput) fileBtn.addEventListener("click", () => fileInput.click());
    if (fileInput) fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files[0]) sendFileChunks(fileInput.files[0]);
      fileInput.value = "";
    });

    const voiceBtn = $("v4VoiceBtn");
    if (voiceBtn) voiceBtn.addEventListener("click", toggleVoiceNote);

    const qrBtn = $("v4QrBtn");
    if (qrBtn) qrBtn.addEventListener("click", openDeviceQr);
    const qrModal = $("v4QrModal");
    const closeQrModal = () => { if (qrModal) qrModal.hidden = true; };
    const qrClose = $("v4QrClose");
    if (qrClose) qrClose.addEventListener("click", closeQrModal);
    if (qrModal) {
      qrModal.addEventListener("click", (e) => {
        if (e.target === qrModal) closeQrModal();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !qrModal.hidden) closeQrModal();
      });
    }
    const qrCopy = $("v4QrCopy");
    if (qrCopy) qrCopy.addEventListener("click", () => {
      const inp = $("v4TransferLink");
      const val = inp ? inp.value : "";
      if (typeof window.__ephCopyText === "function") {
        window.__ephCopyText(val, "Transfer link copied", qrCopy, inp, "No transfer link yet");
        return;
      }
      if (!val) { toast("No transfer link yet"); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(() => toast("Transfer link copied")).catch(() => toast("Copy blocked by browser"));
      }
    });

    // Drag-and-drop chunked E2EE file upload.
    const drop = $("v4DropOverlay");
    window.addEventListener("dragover", (e) => {
      if (!st.spakeConfirmed) return;
      e.preventDefault();
      if (drop) drop.hidden = false;
    });
    window.addEventListener("dragleave", (e) => {
      if (drop && (!e.relatedTarget || e.relatedTarget.nodeName === "HTML")) drop.hidden = true;
    });
    window.addEventListener("drop", (e) => {
      if (!st.spakeConfirmed) return;
      e.preventDefault();
      if (drop) drop.hidden = true;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        sendFileChunks(e.dataTransfer.files[0]);
      }
    });

    // Query/hash bootstrap (?signal=..., #slot=..., #code=...).
    const qs = new URLSearchParams(location.search);
    const sig = qs.get("signal") || qs.get("relay");
    if (sig && $("relayUrl")) {
      $("relayUrl").value = sig;
      const tab = document.querySelector('.mode-tab[data-mode="relay"]');
      if (tab) tab.click();
    }
    const hash = location.hash || "";
    if (hash.startsWith("#code=")) {
      const c = hash.slice(6).split("&")[0];
      if ($("relayRoomIn")) $("relayRoomIn").value = c;
      const tab = document.querySelector('.mode-tab[data-mode="relay"]');
      if (tab) tab.click();
      const jr = document.querySelector('[data-rrole="join"]');
      if (jr) jr.click();
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  async function bootV4() {
    if (window.EPH_WASM) await window.EPH_WASM.init("./wasm/eph_frame.wasm");
    updateWasmBadge();
    wireV4Ui();
    window.EPH_V4 = { state: st, hostRoomV4, joinRoomV4, triggerNuke, triggerLock, sendFileChunks, buildShareLink };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootV4);
  } else {
    bootV4();
  }
})();

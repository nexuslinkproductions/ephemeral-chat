// Ephemeral Chat Zero-Disk RAM-Only Signaling Relay (Cloudflare Workers + Durable Objects).
// Protocol-compatible with 03-build/relay-rs (WS push + SPAKE2+ + Trickle ICE + HTTP /room/:slot/*).
// STRICT ZERO-DISK: never calls ctx.storage, KV, D1, or R2. All room state lives strictly in RAM
// with a hard 300-second TTL and immediate memory wipe on burn/nuke or expiry.

import { DurableObject } from "cloudflare:workers";

const TTL_MS = 300_000; // 5 minutes RAM-only TTL
const MAX_HTTP_BODY = 16 * 1024;
const MAX_WS_FRAME = 64 * 1024;
const MAX_ICE_QUEUE = 64;
const MAX_SPAKE_QUEUE = 16;
const MAX_PEERS_PER_ROOM = 8;
const MAX_ROOMS_IN_POOL = 512;

const DEFAULT_ICE_SERVERS = [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Room-Token, X-Panic-Token",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function emptyResponse(status = 204) {
  return new Response(null, { status, headers: CORS_HEADERS });
}

function validateSlot(slot) {
  return typeof slot === "string" && /^[0-9a-f]{64}$/.test(slot);
}

function isValidB64Url(s) {
  return typeof s === "string" && s.length > 0 && /^[A-Za-z0-9_-]+$/.test(s);
}

function b64UrlByteLen(s) {
  return Math.floor((s.length * 3) / 4);
}

function validateEnvelopeValue(val, maxCtBytes) {
  if (!val || typeof val !== "object" || Array.isArray(val)) return { err: "bad_shape" };
  for (const k of Object.keys(val)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") return { err: "pollution" };
  }
  if (val.v !== 1) return { err: "bad_version" };
  if (!isValidB64Url(val.iv) || !isValidB64Url(val.ct)) return { err: "bad_b64url" };
  const ivLen = b64UrlByteLen(val.iv);
  const ctLen = b64UrlByteLen(val.ct);
  if (ivLen < 12 || ivLen > 64) return { err: "bad_iv_len" };
  if (ctLen < 16 || ctLen > maxCtBytes) return { err: "bad_ct_len" };
  return { env: { v: 1, iv: val.iv, ct: val.ct } };
}

function newToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  let out = "";
  for (let i = 0; i < b.length; i++) out += b[i].toString(16).padStart(2, "0");
  return out;
}

function ctEq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getRoomTokenHeader(request) {
  return request.headers.get("x-room-token") || request.headers.get("x-panic-token") || "";
}

function makeRoom() {
  return {
    createdAt: Date.now(),
    lastActive: Date.now(),
    locked: false,
    creatorToken: null,
    peerToken: null,
    offer: null,
    answer: null,
    hostIce: [],
    peerIce: [],
    spakePending: []
  };
}

function tokenMatchesRoom(room, tok) {
  if (!room || !tok) return false;
  let ok = false;
  if (room.creatorToken && ctEq(room.creatorToken, tok)) ok = true;
  if (room.peerToken && ctEq(room.peerToken, tok)) ok = true;
  return ok;
}

function wipeRoom(room) {
  if (!room) return;
  room.offer = null;
  room.answer = null;
  room.creatorToken = null;
  room.peerToken = null;
  room.hostIce.length = 0;
  room.peerIce.length = 0;
  room.spakePending.length = 0;
  room.locked = true;
}

function safeWsSend(ws, str) {
  try {
    ws.send(str);
    return true;
  } catch (_) {
    return false;
  }
}

export class EphemeralRoomRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // STRICT RAM ONLY: never touches ctx.storage.
    this.rooms = new Map();
    this.nextSubId = 1;
  }

  getRoomSockets(slot) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const meta = ws.deserializeAttachment() || {};
      if (meta.room === slot) out.push({ ws, meta });
    }
    return out;
  }

  sweepExpired() {
    const now = Date.now();
    for (const [slot, room] of this.rooms.entries()) {
      const expired = now - room.createdAt >= TTL_MS && now - room.lastActive >= TTL_MS;
      if (expired) {
        const msg = JSON.stringify({ type: "room-nuked", room: slot, reason: "ttl_expired" });
        for (const { ws } of this.getRoomSockets(slot)) {
          safeWsSend(ws, msg);
          try { ws.close(1000, "ttl_expired"); } catch (_) {}
        }
        wipeRoom(room);
        this.rooms.delete(slot);
      }
    }
  }

  getOrCreateRoom(slot) {
    this.sweepExpired();
    let room = this.rooms.get(slot);
    if (!room) {
      if (this.rooms.size >= MAX_ROOMS_IN_POOL) {
        const oldestKey = this.rooms.keys().next().value;
        if (oldestKey) {
          const old = this.rooms.get(oldestKey);
          wipeRoom(old);
          this.rooms.delete(oldestKey);
        }
      }
      room = makeRoom();
      this.rooms.set(slot, room);
    }
    room.lastActive = Date.now();
    return room;
  }

  sendToOthers(slot, senderSubId, payloadStr) {
    let delivered = 0;
    for (const { ws, meta } of this.getRoomSockets(slot)) {
      if (meta.subId !== senderSubId && safeWsSend(ws, payloadStr)) {
        delivered += 1;
      }
    }
    return delivered;
  }

  nukeRoom(slot, reason) {
    const room = this.rooms.get(slot);
    const sockets = this.getRoomSockets(slot);
    if (!room && sockets.length === 0) return false;
    const msg = JSON.stringify({ type: "room-nuked", room: slot, reason });
    for (const { ws } of sockets) {
      safeWsSend(ws, msg);
      try { ws.close(1000, "nuked"); } catch (_) {}
    }
    if (room) wipeRoom(room);
    this.rooms.delete(slot);
    return true;
  }

  async fetch(request) {
    this.sweepExpired();
    if (request.method === "OPTIONS") {
      return emptyResponse(204);
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/ws" && (request.headers.get("Upgrade") || "").toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      const subId = this.nextSubId++;
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ subId, room: "", role: "" });
      return new Response(null, { status: 101, webSocket: client });
    }

    const m = path.match(/^\/(?:room|slot)\/([0-9a-f]{64})(?:\/(offer|answer|lock|nuke))?$/);
    if (!m) {
      return jsonResponse({ error: "not_found" }, 404);
    }
    const slot = m[1];
    const action = m[2] || "";

    if (action === "offer" && request.method === "PUT") {
      return this.handlePutOffer(request, slot);
    }
    if (action === "offer" && request.method === "GET") {
      const room = this.rooms.get(slot);
      if (!room || !room.offer) return jsonResponse({ error: "not_found" }, 404);
      room.lastActive = Date.now();
      return new Response(room.offer, {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    if (action === "answer" && request.method === "PUT") {
      return this.handlePutAnswer(request, slot);
    }
    if (action === "answer" && request.method === "GET") {
      const room = this.rooms.get(slot);
      if (!room || !room.answer) return emptyResponse(204);
      const ans = room.answer;
      room.answer = null;
      if (this.getRoomSockets(slot).length === 0) {
        wipeRoom(room);
        this.rooms.delete(slot);
      }
      return new Response(ans, {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    if (action === "lock" && request.method === "POST") {
      const room = this.rooms.get(slot);
      if (!room) return jsonResponse({ error: "not_found" }, 404);
      const tok = getRoomTokenHeader(request);
      if (!tokenMatchesRoom(room, tok)) return jsonResponse({ error: "forbidden" }, 403);
      room.locked = true;
      const push = JSON.stringify({ type: "room-locked", room: slot });
      for (const { ws } of this.getRoomSockets(slot)) safeWsSend(ws, push);
      return jsonResponse({ ok: true, locked: true });
    }
    if (action === "nuke" && (request.method === "POST" || request.method === "DELETE")) {
      const room = this.rooms.get(slot);
      if (!room) return jsonResponse({ error: "not_found" }, 404);
      const tok = getRoomTokenHeader(request);
      if (!tokenMatchesRoom(room, tok)) return jsonResponse({ error: "forbidden" }, 403);
      this.nukeRoom(slot, "panic");
      return jsonResponse({ ok: true, nuked: true });
    }
    if (action === "" && request.method === "DELETE") {
      const room = this.rooms.get(slot);
      if (!room) return jsonResponse({ error: "not_found" }, 404);
      const tok = getRoomTokenHeader(request);
      if (!tokenMatchesRoom(room, tok)) return jsonResponse({ error: "forbidden" }, 403);
      this.nukeRoom(slot, "burn");
      return jsonResponse({ ok: true, burned: true });
    }

    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  async parseEnvelopeBody(request) {
    const raw = await request.text();
    if (raw.length > MAX_HTTP_BODY) return { status: 413, err: "too_large" };
    let val;
    try { val = JSON.parse(raw); } catch (_) { return { status: 400, err: "bad_json" }; }
    const checked = validateEnvelopeValue(val, MAX_HTTP_BODY);
    if (checked.err) return { status: 400, err: checked.err };
    return { env: checked.env, json: JSON.stringify(checked.env) };
  }

  async handlePutOffer(request, slot) {
    const parsed = await this.parseEnvelopeBody(request);
    if (parsed.err) return jsonResponse({ error: parsed.err }, parsed.status);

    const existing = this.rooms.get(slot);
    if (existing) {
      if (existing.locked) return jsonResponse({ error: "room_locked" }, 423);
      const tok = getRoomTokenHeader(request);
      if (existing.offer && !tokenMatchesRoom(existing, tok)) {
        return jsonResponse({ error: "slot_occupied" }, 409);
      }
    }
    const room = this.getOrCreateRoom(slot);
    const token = newToken();
    room.offer = parsed.json;
    if (!room.creatorToken) room.creatorToken = token;

    const push = JSON.stringify({ type: "signal", room: slot, role: "host", envelope: parsed.env });
    for (const { ws, meta } of this.getRoomSockets(slot)) {
      if (meta.role === "peer") safeWsSend(ws, push);
    }
    return jsonResponse({ ok: true, token });
  }

  async handlePutAnswer(request, slot) {
    const parsed = await this.parseEnvelopeBody(request);
    if (parsed.err) return jsonResponse({ error: parsed.err }, parsed.status);

    const room = this.rooms.get(slot);
    if (!room) return jsonResponse({ error: "not_found" }, 404);
    if (room.locked) return jsonResponse({ error: "room_locked" }, 423);
    room.lastActive = Date.now();
    const token = newToken();
    room.answer = parsed.json;
    if (!room.peerToken) room.peerToken = token;

    const push = JSON.stringify({ type: "signal", room: slot, role: "peer", envelope: parsed.env });
    for (const { ws, meta } of this.getRoomSockets(slot)) {
      if (meta.role === "host") safeWsSend(ws, push);
    }
    return jsonResponse({ ok: true, token });
  }

  cleanupSocket(ws) {
    const meta = ws.deserializeAttachment() || {};
    if (!meta.room) return;
    const slot = meta.room;
    const myRole = meta.role || "";
    const subId = meta.subId || 0;
    ws.serializeAttachment({ subId, room: "", role: "" });

    const remaining = this.getRoomSockets(slot);
    const leave = JSON.stringify({
      type: "peer-left",
      room: slot,
      role: myRole,
      peers: remaining.length
    });
    for (const s of remaining) safeWsSend(s.ws, leave);

    const room = this.rooms.get(slot);
    if (room && remaining.length === 0 && !room.offer && !room.answer) {
      wipeRoom(room);
      this.rooms.delete(slot);
    }
  }

  async webSocketMessage(ws, message) {
    this.sweepExpired();
    if (typeof message !== "string") {
      safeWsSend(ws, JSON.stringify({ type: "error", error: "text_json_only" }));
      return;
    }
    if (message.length > MAX_WS_FRAME) {
      safeWsSend(ws, JSON.stringify({ type: "error", error: "frame_too_large" }));
      return;
    }
    let msg;
    try {
      msg = JSON.parse(message);
    } catch (_) {
      safeWsSend(ws, JSON.stringify({ type: "error", error: "bad_json" }));
      return;
    }
    const msgType = typeof msg.type === "string" ? msg.type : "";
    const meta = ws.deserializeAttachment() || { subId: this.nextSubId++, room: "", role: "" };

    if (msgType === "ping") {
      safeWsSend(ws, JSON.stringify({ type: "pong", ts: Math.floor(Date.now() / 1000) }));
      return;
    }

    if (msgType === "join") {
      const roomSlot = msg.room;
      if (!validateSlot(roomSlot)) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: "invalid_room_slot" }));
        return;
      }
      const role = msg.role === "host" ? "host" : "peer";
      if (meta.room && meta.room !== roomSlot) this.cleanupSocket(ws);

      const room = this.getOrCreateRoom(roomSlot);
      if (room.locked) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: "room_locked" }));
        return;
      }
      const existingSockets = this.getRoomSockets(roomSlot).filter((s) => s.meta.subId !== meta.subId);
      if (existingSockets.length >= MAX_PEERS_PER_ROOM) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: "room_full" }));
        return;
      }

      const issued = newToken();
      if (role === "host" && !room.creatorToken) room.creatorToken = issued;
      else if (!room.peerToken) room.peerToken = issued;

      ws.serializeAttachment({ subId: meta.subId, room: roomSlot, role });
      const peersCount = existingSockets.length + 1;

      const notice = JSON.stringify({
        type: "peer-joined",
        room: roomSlot,
        role,
        peers: peersCount
      });
      for (const s of existingSockets) safeWsSend(s.ws, notice);

      const qIce = role === "peer" ? room.hostIce.splice(0) : room.peerIce.splice(0);
      const qSpake = peersCount >= 2 ? room.spakePending.splice(0) : [];

      safeWsSend(ws, JSON.stringify({
        type: "joined",
        room: roomSlot,
        role,
        peers: peersCount,
        locked: room.locked,
        token: issued,
        iceServers: DEFAULT_ICE_SERVERS,
        iceExpiresAt: Math.floor((Date.now() + TTL_MS) / 1000)
      }));

      if (role === "peer" && room.offer) {
        try {
          safeWsSend(ws, JSON.stringify({
            type: "signal",
            room: roomSlot,
            role: "host",
            envelope: JSON.parse(room.offer)
          }));
        } catch (_) {}
      } else if (role === "host" && room.answer) {
        try {
          safeWsSend(ws, JSON.stringify({
            type: "signal",
            room: roomSlot,
            role: "peer",
            envelope: JSON.parse(room.answer)
          }));
        } catch (_) {}
      }

      for (const cand of qIce) {
        safeWsSend(ws, JSON.stringify({ type: "ice", room: roomSlot, candidate: cand }));
      }
      for (const item of qSpake) {
        safeWsSend(ws, JSON.stringify({
          type: "spake",
          room: roomSlot,
          step: item.step,
          payload: item.payload
        }));
      }
      return;
    }

    if (!meta.room) {
      safeWsSend(ws, JSON.stringify({ type: "error", error: "not_joined" }));
      return;
    }
    const joinedRoom = meta.room;
    const myRole = meta.role || "peer";
    const room = this.getOrCreateRoom(joinedRoom);

    if (msgType === "signal") {
      const checked = validateEnvelopeValue(msg.envelope, MAX_WS_FRAME);
      if (checked.err) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: checked.err }));
        return;
      }
      const envStr = JSON.stringify(checked.env);
      if (myRole === "host") room.offer = envStr;
      else room.answer = envStr;
      const push = JSON.stringify({
        type: "signal",
        room: joinedRoom,
        role: myRole,
        envelope: checked.env
      });
      this.sendToOthers(joinedRoom, meta.subId, push);
      return;
    }

    if (msgType === "ice") {
      if (!msg.candidate) return;
      const push = JSON.stringify({
        type: "ice",
        room: joinedRoom,
        role: myRole,
        candidate: msg.candidate
      });
      const delivered = this.sendToOthers(joinedRoom, meta.subId, push);
      if (delivered === 0) {
        const q = myRole === "host" ? room.hostIce : room.peerIce;
        if (q.length < MAX_ICE_QUEUE) q.push(msg.candidate);
      }
      return;
    }

    if (msgType === "spake") {
      if (!msg.payload) return;
      const step = typeof msg.step === "string" ? msg.step : "p1";
      const push = JSON.stringify({
        type: "spake",
        room: joinedRoom,
        role: myRole,
        step,
        payload: msg.payload
      });
      const delivered = this.sendToOthers(joinedRoom, meta.subId, push);
      if (delivered === 0 && room.spakePending.length < MAX_SPAKE_QUEUE) {
        room.spakePending.push({ step, payload: msg.payload });
      }
      return;
    }

    if (msgType === "frame") {
      const checked = validateEnvelopeValue(msg.envelope, MAX_WS_FRAME);
      if (checked.err) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: checked.err }));
        return;
      }
      const push = JSON.stringify({
        type: "frame",
        room: joinedRoom,
        role: myRole,
        envelope: checked.env
      });
      this.sendToOthers(joinedRoom, meta.subId, push);
      return;
    }

    if (msgType === "presence") {
      const push = JSON.stringify({
        type: "presence",
        room: joinedRoom,
        role: myRole,
        typing: Boolean(msg.typing)
      });
      this.sendToOthers(joinedRoom, meta.subId, push);
      return;
    }

    if (msgType === "lock") {
      const tok = typeof msg.token === "string" ? msg.token : "";
      const allowed = tok ? tokenMatchesRoom(room, tok) : true;
      if (!allowed) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: "unauthorized" }));
        return;
      }
      room.locked = true;
      const push = JSON.stringify({ type: "room-locked", room: joinedRoom });
      for (const s of this.getRoomSockets(joinedRoom)) safeWsSend(s.ws, push);
      return;
    }

    if (msgType === "nuke") {
      const target = validateSlot(msg.room) ? msg.room : joinedRoom;
      const targetRoom = this.rooms.get(target);
      const tok = typeof msg.token === "string" ? msg.token : "";
      const allowed = !targetRoom || !tok || tokenMatchesRoom(targetRoom, tok);
      if (!allowed) {
        safeWsSend(ws, JSON.stringify({ type: "error", error: "unauthorized" }));
        return;
      }
      this.nukeRoom(target, "panic");
      return;
    }

    safeWsSend(ws, JSON.stringify({ type: "error", error: "unknown_type" }));
  }

  async webSocketClose(ws) {
    this.cleanupSocket(ws);
  }

  async webSocketError(ws) {
    this.cleanupSocket(ws);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return emptyResponse(204);
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/" || path === "/health") {
      return jsonResponse({
        ok: true,
        engine: "cf-do-ram-relay",
        zeroDisk: true,
        ttlSec: Math.floor(TTL_MS / 1000),
        spake2p: true,
        trickleIce: true
      });
    }

    if (path === "/ice") {
      const ttlSec = Math.floor(TTL_MS / 1000);
      return jsonResponse({
        iceServers: DEFAULT_ICE_SERVERS,
        ttlSec,
        expiresAt: Math.floor(Date.now() / 1000) + ttlSec
      });
    }

    if (path === "/ws") {
      const roomParam = url.searchParams.get("room") || "";
      const doKey = validateSlot(roomParam) ? "room:" + roomParam : "compat-pool";
      const stub = env.ROOM_RELAY.get(env.ROOM_RELAY.idFromName(doKey));
      return stub.fetch(request);
    }

    const m = path.match(/^\/(?:room|slot)\/([0-9a-f]{64})(?:\/(?:offer|answer|lock|nuke))?$/);
    if (m) {
      const slot = m[1];
      const stub = env.ROOM_RELAY.get(env.ROOM_RELAY.idFromName("room:" + slot));
      return stub.fetch(request);
    }

    return jsonResponse({ error: "not_found" }, 404);
  }
};

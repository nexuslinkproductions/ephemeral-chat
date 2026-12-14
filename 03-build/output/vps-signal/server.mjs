#!/usr/bin/env node
// Ephemeral Chat v3 hardened rendezvous server.
// RAM only, zero payload logging, zero disk. Blind ciphertext storage: the
// browser derives the slot and AES key from the room code, the server only
// ever holds { v, iv, ct } plus an opaque burn token.
import http from 'node:http';
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const TTL_MS = Math.min(300000, Math.max(500, Number(process.env.TTL_MS || 120000)));
const MAX_BODY = 16 * 1024;
const MAX_ROOMS = Math.max(1, Number(process.env.MAX_ROOMS || 500));
const MAX_RATES = 10000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX = Math.max(1, Number(process.env.RATE_MAX || 60));
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SERVE_APP = process.argv.includes('--serve-app');

// Pure RAM stores. No disk, no logs of payloads or IPs.
const rooms = new Map();
const rates = new Map();

function secHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  if (ALLOWED_ORIGIN !== '*') res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Room-Token');
  res.setHeader('Access-Control-Max-Age', '600');
}

function sendJson(res, status, obj) {
  secHeaders(res);
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendEmpty(res, status) {
  secHeaders(res);
  res.writeHead(status);
  res.end();
}

function clientIp(req) {
  if (TRUST_PROXY) {
    const raw = String(req.headers['x-forwarded-for'] || '');
    const last = raw.split(',').pop().trim();
    if (last) return last;
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// Fixed-window rate limiter per client IP.
function rateOk(ip) {
  const now = Date.now();
  let bucket = rates.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    if (!bucket && rates.size >= MAX_RATES) {
      const oldestKey = rates.keys().next().value;
      if (oldestKey !== undefined) rates.delete(oldestKey);
    }
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rates.set(ip, bucket);
  }
  bucket.count++;
  return bucket.count <= RATE_MAX;
}

function sweep() {
  const now = Date.now();
  for (const [slot, room] of rooms) {
    if (now - room.createdAt >= TTL_MS) rooms.delete(slot);
  }
  for (const [ip, bucket] of rates) {
    if (now >= bucket.resetAt) rates.delete(ip);
  }
}

// LRU eviction when at capacity: drop the oldest room.
function evictIfNeeded() {
  if (rooms.size < MAX_ROOMS) return;
  let oldestKey = null;
  let oldestAt = Infinity;
  for (const [slot, room] of rooms) {
    if (room.createdAt < oldestAt) { oldestAt = room.createdAt; oldestKey = slot; }
  }
  if (oldestKey !== null) rooms.delete(oldestKey);
}

setInterval(sweep, 10000).unref();

// Base64url decoded byte length.
function b64ByteLen(s) {
  let pad = 0;
  if (s.endsWith('==')) pad = 2;
  else if (s.endsWith('=')) pad = 1;
  return Math.floor((s.length * 3) / 4) - pad;
}

// Reject prototype pollution keys during parse.
function safeParse(text) {
  return JSON.parse(text, function (key, value) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw new Error('pollution');
    }
    return value;
  });
}

// Validate the relay envelope into a fresh null-prototype object.
function validateEnvelope(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad_shape');
  if (!Object.prototype.hasOwnProperty.call(parsed, 'v') || parsed.v !== 1) throw new Error('bad_shape');
  if (!Object.prototype.hasOwnProperty.call(parsed, 'iv') || !Object.prototype.hasOwnProperty.call(parsed, 'ct')) {
    throw new Error('bad_shape');
  }
  if (typeof parsed.iv !== 'string' || !/^[A-Za-z0-9_-]+$/.test(parsed.iv)) throw new Error('bad_shape');
  if (typeof parsed.ct !== 'string' || !/^[A-Za-z0-9_-]+$/.test(parsed.ct)) throw new Error('bad_shape');
  const ivLen = b64ByteLen(parsed.iv);
  const ctLen = b64ByteLen(parsed.ct);
  if (ivLen < 12 || ivLen > 64) throw new Error('bad_shape');
  if (ctLen < 16 || ctLen > MAX_BODY) throw new Error('bad_shape');
  const out = Object.create(null);
  out.v = 1;
  out.iv = parsed.iv;
  out.ct = parsed.ct;
  return JSON.stringify(out);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > MAX_BODY) {
        done = true;
        reject(Object.assign(new Error('too_large'), { code: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = safeParse(text);
        resolve(validateEnvelope(parsed));
      } catch (err) {
        reject(Object.assign(new Error('bad_payload'), { code: 400 }));
      }
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

const server = http.createServer(async (req, res) => {
  try {
    const ip = clientIp(req);
    if (!rateOk(ip)) {
      sendJson(res, 429, { error: 'rate_limit' });
      return;
    }

    if (req.method === 'OPTIONS') {
      sendEmpty(res, 204);
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true, ttlSec: Math.round(TTL_MS / 1000), rooms: rooms.size });
      return;
    }

    // Optional static app behind --serve-app.
    if (SERVE_APP && req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      try {
        const localApp = join(HERE, 'ephemeral-chat-v3.html');
        const parentApp = join(HERE, '..', 'ephemeral-chat-v3.html');
        const html = readFileSync(existsSync(localApp) ? localApp : parentApp);
        secHeaders(res);
        res.setHeader('Content-Security-Policy',
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src https: http:; base-uri 'none'; form-action 'none'");
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
        res.end(html);
      } catch (_) {
        sendJson(res, 404, { error: 'app_not_found' });
      }
      return;
    }

    // Burn route: DELETE /room/<slot> with a creator or peer token.
    const burnMatch = /^\/room\/([0-9a-f]{64})$/.exec(url.pathname);
    if (req.method === 'DELETE' && burnMatch) {
      const slot = burnMatch[1];
      const room = rooms.get(slot);
      if (!room) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const token = String(req.headers['x-room-token'] || '');
      if (!token) {
        sendJson(res, 403, { error: 'token_required' });
        return;
      }
      const okCreator = safeEqual(token, room.creatorToken);
      const okPeer = room.peerToken ? safeEqual(token, room.peerToken) : false;
      if (!okCreator && !okPeer) {
        sendJson(res, 403, { error: 'forbidden' });
        return;
      }
      rooms.delete(slot);
      sendJson(res, 200, { ok: true, burned: true });
      return;
    }

    const match = /^\/room\/([0-9a-f]{64})\/(offer|answer)$/.exec(url.pathname);
    if (!match) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }

    const slot = match[1];
    const kind = match[2];
    const now = Date.now();
    const existing = rooms.get(slot);
    if (existing && now - existing.createdAt >= TTL_MS) rooms.delete(slot);
    const room = rooms.get(slot);

    if (req.method === 'PUT' && kind === 'offer') {
      if (room) {
        sendJson(res, 409, { error: 'slot_taken' });
        return;
      }
      evictIfNeeded();
      let payload;
      try {
        const raw = await readBody(req);
        payload = raw;
      } catch (err) {
        sendJson(res, err.code === 413 ? 413 : 400, { error: 'invalid_payload' });
        return;
      }
      const creatorToken = newToken();
      rooms.set(slot, { offer: payload, answer: null, createdAt: Date.now(), creatorToken, peerToken: null });
      sendJson(res, 201, { ok: true, token: creatorToken });
      return;
    }

    if (req.method === 'GET' && kind === 'offer') {
      if (!room || !room.offer) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      secHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(room.offer)
      });
      res.end(room.offer);
      return;
    }

    if (req.method === 'PUT' && kind === 'answer') {
      if (!room) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      if (room.answer) {
        sendJson(res, 409, { error: 'already_answered' });
        return;
      }
      let payload;
      try {
        room.answer = await readBody(req);
        payload = room.answer;
      } catch (err) {
        sendJson(res, err.code === 413 ? 413 : 400, { error: 'invalid_payload' });
        return;
      }
      const peerToken = newToken();
      room.peerToken = peerToken;
      sendJson(res, 201, { ok: true, token: peerToken });
      return;
    }

    if (req.method === 'GET' && kind === 'answer') {
      if (!room) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      if (!room.answer) {
        sendEmpty(res, 204);
        return;
      }
      const payload = room.answer;
      // One-shot pickup: drop from RAM the moment it is delivered.
      rooms.delete(slot);
      secHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload)
      });
      res.end(payload);
      return;
    }

    if (req.method === 'DELETE') {
      if (!room) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const token = String(req.headers['x-room-token'] || '');
      if (!token) {
        sendJson(res, 403, { error: 'token_required' });
        return;
      }
      const okCreator = safeEqual(token, room.creatorToken);
      const okPeer = room.peerToken ? safeEqual(token, room.peerToken) : false;
      if (!okCreator && !okPeer) {
        sendJson(res, 403, { error: 'forbidden' });
        return;
      }
      rooms.delete(slot);
      sendJson(res, 200, { ok: true, burned: true });
      return;
    }

    sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
    else res.end();
  }
});

// Slowloris and keepalive hardening.
server.requestTimeout = 20000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 5000;

server.listen(PORT, HOST, () => {
  process.stdout.write('ephemeral-v3-signal listening on http://' + HOST + ':' + PORT + ' (RAM only, TTL ' + TTL_MS + 'ms' + (SERVE_APP ? ', serving app' : '') + ')\n');
});

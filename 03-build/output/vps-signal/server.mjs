#!/usr/bin/env node
import http from 'node:http';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const TTL_MS = Math.min(300000, Math.max(15000, Number(process.env.TTL_MS || 120000)));
const MAX_BODY = 16 * 1024;
const MAX_ROOMS = 500;
const RATE_WINDOW_MS = 60000;
const RATE_MAX = 60;

// Pure RAM stores; zero disk persistence, zero payload logging.
const rooms = new Map();
const rates = new Map();

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendJson(res, status, obj) {
  cors(res);
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendEmpty(res, status) {
  cors(res);
  res.writeHead(status);
  res.end();
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function rateOk(ip) {
  const now = Date.now();
  let bucket = rates.get(ip);
  if (!bucket || now >= bucket.resetAt) {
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

setInterval(sweep, 10000).unref();

function readBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') throw new Error('bad_json');
        if (parsed.v !== 1 || typeof parsed.iv !== 'string' || typeof parsed.ct !== 'string') {
          throw new Error('bad_shape');
        }
        if (parsed.iv.length < 12 || parsed.iv.length > 64 || parsed.ct.length < 16 || parsed.ct.length > MAX_BODY) {
          throw new Error('bad_shape');
        }
        resolve(JSON.stringify({ v: 1, iv: parsed.iv, ct: parsed.ct }));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendEmpty(res, 204);
    return;
  }

  const ip = clientIp(req);
  if (!rateOk(ip)) {
    sendJson(res, 429, { error: 'rate_limit' });
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { ok: true, ttlSec: Math.round(TTL_MS / 1000) });
    return;
  }

  const match = /^\/room\/([0-9a-f]{32,64})\/(offer|answer)$/.exec(url.pathname);
  if (!match) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  const slot = match[1];
  const kind = match[2];
  const now = Date.now();
  const existing = rooms.get(slot);
  if (existing && now - existing.createdAt >= TTL_MS) {
    rooms.delete(slot);
  }
  const room = rooms.get(slot);

  if (req.method === 'PUT' && kind === 'offer') {
    if (room) {
      sendJson(res, 409, { error: 'slot_taken' });
      return;
    }
    if (rooms.size >= MAX_ROOMS) {
      sweep();
      if (rooms.size >= MAX_ROOMS) {
        sendJson(res, 503, { error: 'capacity' });
        return;
      }
    }
    try {
      const payload = await readBody(req);
      rooms.set(slot, { offer: payload, answer: null, createdAt: Date.now() });
      sendJson(res, 201, { ok: true });
    } catch (err) {
      sendJson(res, err && err.message === 'too_large' ? 413 : 400, { error: 'invalid_payload' });
    }
    return;
  }

  if (req.method === 'GET' && kind === 'offer') {
    if (!room || !room.offer) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    cors(res);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(room.offer),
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
    try {
      const payload = await readBody(req);
      room.answer = payload;
      sendJson(res, 201, { ok: true });
    } catch (err) {
      sendJson(res, err && err.message === 'too_large' ? 413 : 400, { error: 'invalid_payload' });
    }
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
    // One-shot pickup: delete from RAM immediately on delivery.
    rooms.delete(slot);
    cors(res);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
    });
    res.end(payload);
    return;
  }

  sendJson(res, 405, { error: 'method_not_allowed' });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`ephemeral-vps-signal listening on http://${HOST}:${PORT} (RAM only, TTL ${TTL_MS}ms)\n`);
});

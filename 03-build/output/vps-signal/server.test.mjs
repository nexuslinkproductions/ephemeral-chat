// Integration tests for the hardened v3 relay server. Run with:
//   node --test server.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), 'server.mjs');
let portBase = 8800;

function nextPort() {
  return ++portBase;
}

async function startServer(env = {}, extraArgs = []) {
  const port = nextPort();
  const child = spawn(process.execPath, [SERVER, ...extraArgs], {
    env: { ...process.env, PORT: String(port), RATE_MAX: '60', TTL_MS: '120000', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const url = 'http://127.0.0.1:' + port;
  // Wait for the listening line on stdout so no HTTP request is spent on readiness.
  await new Promise((resolve, reject) => {
    let buf = '';
    const to = setTimeout(() => reject(new Error('server did not come up on port ' + port)), 6000);
    child.stdout.on('data', (d) => {
      buf += d.toString();
      if (buf.includes('listening')) { clearTimeout(to); resolve(); }
    });
    child.stderr.on('data', () => {});
    child.on('exit', (code) => { clearTimeout(to); reject(new Error('server exited early: ' + code)); });
  });
  return { child, url, port };
}

function makePayload(ctLen = 24) {
  const iv = Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('base64url');
  const ct = Buffer.from(crypto.getRandomValues(new Uint8Array(ctLen))).toString('base64url');
  return JSON.stringify({ v: 1, iv, ct });
}

test('health endpoint responds', async () => {
  const s = await startServer();
  try {
    const r = await fetch(s.url + '/health');
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(typeof j.ttlSec, 'number');
  } finally {
    s.child.kill();
  }
});

test('offer and answer one shot pickup deletes the room', async () => {
  const s = await startServer();
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    const put = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: makePayload()
    });
    assert.equal(put.status, 201);
    const putJ = await put.json();
    assert.equal(typeof putJ.token, 'string');

    const getOffer = await fetch(s.url + '/room/' + slot + '/offer');
    assert.equal(getOffer.status, 200);
    const offerBody = await getOffer.json();
    assert.equal(offerBody.v, 1);

    const putAns = await fetch(s.url + '/room/' + slot + '/answer', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: makePayload()
    });
    assert.equal(putAns.status, 201);

    const getAns = await fetch(s.url + '/room/' + slot + '/answer');
    assert.equal(getAns.status, 200);
    await getAns.json();

    // one shot: room is gone now
    const getAns2 = await fetch(s.url + '/room/' + slot + '/answer');
    assert.equal(getAns2.status, 404);
    const getOffer2 = await fetch(s.url + '/room/' + slot + '/offer');
    assert.equal(getOffer2.status, 404);
  } finally {
    s.child.kill();
  }
});

test('room expires after TTL', async () => {
  const s = await startServer({ TTL_MS: '800' });
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    const put = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: makePayload()
    });
    assert.equal(put.status, 201);
    await new Promise((r) => setTimeout(r, 1100));
    const get = await fetch(s.url + '/room/' + slot + '/offer');
    assert.equal(get.status, 404);
  } finally {
    s.child.kill();
  }
});

test('oversized payload is rejected with 413', async () => {
  const s = await startServer();
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    const put = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: makePayload(20000)
    });
    assert.equal(put.status, 413);
  } finally {
    s.child.kill();
  }
});

test('malformed payloads are rejected with 400', async () => {
  const s = await startServer();
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    // not json
    let r = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: 'not json'
    });
    assert.equal(r.status, 400);
    // iv too short
    r = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 1, iv: 'AA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAA' })
    });
    assert.equal(r.status, 400);
    // missing ct
    r = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 1, iv: 'AAAAAAAAAAAAAAAA' })
    });
    assert.equal(r.status, 400);
    // wrong version
    r = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 2, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAA' })
    });
    assert.equal(r.status, 400);
  } finally {
    s.child.kill();
  }
});

test('prototype pollution payloads are rejected', async () => {
  const s = await startServer();
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    const r = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: '{"__proto__":{"polluted":true},"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAAAAAAAAAAAAAAAAAAAAAA"}'
    });
    assert.equal(r.status, 400);
    const r2 = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: '{"constructor":{"prototype":{"polluted":true}},"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAAAAAAAAAAAAAAAAAAAAAA"}'
    });
    assert.equal(r2.status, 400);
    // server still healthy and a clean payload works
    const r3 = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: makePayload()
    });
    assert.equal(r3.status, 201);
  } finally {
    s.child.kill();
  }
});

test('burn requires a valid creator or peer token, constant time', async () => {
  const s = await startServer();
  try {
    const slot = crypto.getRandomValues(new Uint8Array(32)).reduce((a, b) => b = a + b.toString(16).padStart(2, '0'), '');
    const put = await fetch(s.url + '/room/' + slot + '/offer', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: makePayload()
    });
    const { token } = await put.json();

    // no token
    let r = await fetch(s.url + '/room/' + slot, { method: 'DELETE' });
    assert.equal(r.status, 403);
    // wrong token
    r = await fetch(s.url + '/room/' + slot, { method: 'DELETE', headers: { 'X-Room-Token': 'deadbeef' } });
    assert.equal(r.status, 403);
    // correct token burns
    r = await fetch(s.url + '/room/' + slot, { method: 'DELETE', headers: { 'X-Room-Token': token } });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.burned, true);
    // room is gone
    r = await fetch(s.url + '/room/' + slot + '/offer');
    assert.equal(r.status, 404);
  } finally {
    s.child.kill();
  }
});

test('rate limiting returns 429', async () => {
  const s = await startServer({ RATE_MAX: '3' });
  try {
    const codes = [];
    for (let i = 0; i < 4; i++) {
      const r = await fetch(s.url + '/health');
      codes.push(r.status);
    }
    assert.deepEqual(codes, [200, 200, 200, 429]);
  } finally {
    s.child.kill();
  }
});

test('security headers are present', async () => {
  const s = await startServer();
  try {
    const r = await fetch(s.url + '/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.ok(r.headers.get('access-control-allow-origin'));
  } finally {
    s.child.kill();
  }
});

test('spoofed X-Forwarded-For does not bypass rate limit without TRUST_PROXY', async () => {
  const s = await startServer({ RATE_MAX: '1' });
  try {
    const r1 = await fetch(s.url + '/health', { headers: { 'X-Forwarded-For': '1.2.3.4' } });
    const r2 = await fetch(s.url + '/health', { headers: { 'X-Forwarded-For': '5.6.7.8' } });
    assert.deepEqual([r1.status, r2.status], [200, 429]);
  } finally {
    s.child.kill();
  }
});

test('--serve-app serves ephemeral-chat-v3.html on /', async () => {
  const s = await startServer({}, ['--serve-app']);
  try {
    const r = await fetch(s.url + '/');
    assert.equal(r.status, 200);
    const body = await r.text();
    assert.ok(body.includes('Ephemeral Chat'));
  } finally {
    s.child.kill();
  }
});

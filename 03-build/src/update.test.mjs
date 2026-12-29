// node --test 03-build/src/update.test.mjs
// Covers the in-app check and both launchers. The PowerShell cases run only when PWSH points at pwsh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkForUpdate, downloadVerified } from './update.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const HEAD = 'a'.repeat(40);

test('built file matches its release manifest and has no unfilled placeholder', () => {
  const html = readFileSync(at('../output/ephemeral-chat-v3.html'));
  const m = JSON.parse(readFileSync(at('../output/latest.json'), 'utf8'));
  assert.equal(sha(html), m.sha256);
  assert.ok(!/__APP_(VERSION|COMMIT)__/.test(html.toString()));
  assert.ok(html.toString().includes(`const APP_COMMIT = '${m.commit}';`));
});

function fakeFetch(file, manifest) {
  const seen = [];
  const fn = async (url) => {
    seen.push(url);
    if (url.endsWith('/commits/main')) return new Response(HEAD);
    if (url.endsWith('/latest.json')) return new Response(JSON.stringify(manifest));
    return new Response(file);
  };
  return { fn, seen };
}

test('check compares against the manifest at head, download is hash gated', async () => {
  const manifest = { commit: 'bbbbbbb', sha256: sha('new app') };
  const ok = fakeFetch('new app', manifest);
  assert.equal((await checkForUpdate('bbbbbbb', ok.fn)).upToDate, true);
  const u = await checkForUpdate('ccccccc', ok.fn);
  assert.equal(u.upToDate, false);
  assert.ok(u.url.includes(`/${HEAD}/`));
  assert.equal(new TextDecoder().decode(await downloadVerified(u, ok.fn)), 'new app');
  await assert.rejects(downloadVerified(u, fakeFetch('tampered', manifest).fn), /Hash mismatch/);
  await assert.rejects(checkForUpdate('ccccccc', fakeFetch('', { commit: '<img>', sha256: 'x' }).fn), /damaged/);
  await assert.rejects(checkForUpdate('ccccccc', async () => new Response('no', { status: 403 })), /403/);
});

test('same-origin manifest is preferred over GitHub and HTML SPA fallback is rejected', async () => {
  const prevLoc = globalThis.location;
  globalThis.location = { protocol: 'https:', href: 'https://ephemeral.nexuslink.gg/app' };
  try {
    const manifest = { version: '3.4.0', commit: '1234567', sha256: sha('origin app') };
    const seen = [];
    const originFetch = async (url) => {
      seen.push(url);
      if (url === 'https://ephemeral.nexuslink.gg/latest.json') {
        return new Response(JSON.stringify(manifest), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
      if (url === 'https://ephemeral.nexuslink.gg/ephemeral-chat-v3.html') {
        return new Response('origin app');
      }
      return new Response('unexpected', { status: 500 });
    };
    const u = await checkForUpdate('7654321', originFetch);
    assert.equal(u.source, 'origin');
    assert.equal(u.upToDate, false);
    assert.equal(u.url, 'https://ephemeral.nexuslink.gg/ephemeral-chat-v3.html');
    assert.equal(new TextDecoder().decode(await downloadVerified(u, originFetch)), 'origin app');
    assert.ok(!seen.some((x) => x.includes('api.github.com')), 'should not hit GitHub when origin latest.json is valid');

    // When origin returns HTML SPA fallback, must reject it and fall back to GitHub cleanly.
    const fallbackManifest = { commit: 'ddddddd', sha256: sha('gh app') };
    const spaFetch = async (url) => {
      if (url.startsWith('https://ephemeral.nexuslink.gg/')) {
        return new Response('<!doctype html><html></html>', { headers: { 'content-type': 'text/html' } });
      }
      if (url.endsWith('/commits/main')) return new Response(HEAD);
      if (url.endsWith('/latest.json')) return new Response(JSON.stringify(fallbackManifest));
      return new Response('gh app');
    };
    const u2 = await checkForUpdate('ddddddd', spaFetch);
    assert.equal(u2.source, 'github');
    assert.equal(u2.upToDate, true);
  } finally {
    if (prevLoc === undefined) delete globalThis.location;
    else globalThis.location = prevLoc;
  }
});

// A tiny stand-in for api.github.com and raw.githubusercontent.com.
function fakeGitHub(state) {
  return createServer((req, res) => {
    if (req.url === '/head') {
      if (state.slow) return setTimeout(() => res.end(HEAD), 6000).unref();
      return res.end(HEAD);
    }
    if (req.url.endsWith('/latest.json')) return res.end(JSON.stringify({ sha256: sha(state.release) }, null, 2));
    if (req.url.endsWith('.html')) return res.end(state.served ?? state.release);
    res.writeHead(404).end();
  });
}

const launchers = [['sh', 'bash', [at('../../scripts/launch-and-update.sh')], 'ephemeral-chat']];
if (process.env.PWSH) {
  launchers.push(['ps1', process.env.PWSH, ['-NoProfile', '-File', at('../../scripts/launch-and-update.ps1')], 'EphemeralChat']);
}

for (const [name, bin, args, folder] of launchers) {
  test(`launcher ${name}: install, update, reject tampering, survive offline and slow GitHub`, async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'eph-launch-'));
    const state = { release: 'build one' };
    const server = fakeGitHub(state);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    t.after(() => { server.closeAllConnections(); server.close(); rmSync(home, { recursive: true, force: true }); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const app = join(home, folder, 'ephemeral-chat-v3.html');
    const run = (extra = {}) => new Promise((resolve) => {
      const env = {
        ...process.env, HOME: home, XDG_DATA_HOME: home, LOCALAPPDATA: home, EPHEMERAL_OFFLINE: '',
        EPHEMERAL_API: `${origin}/head`, EPHEMERAL_RAW: `${origin}/raw`, EPHEMERAL_NO_LAUNCH: '1', ...extra
      };
      execFile(bin, args, { env, timeout: 30000 }, (err, out, errOut) => resolve({ code: err ? err.code : 0, out: out + errOut }));
    });
    const onDisk = () => readFileSync(app, 'utf8');
    const unreachable = { EPHEMERAL_API: 'http://127.0.0.1:1/head' };

    assert.notEqual((await run(unreachable)).code, 0, 'nothing cached and offline must fail');
    assert.equal(existsSync(app), false);

    assert.equal((await run()).code, 0);
    assert.equal(onDisk(), 'build one');
    assert.ok(!(await run()).out.includes('Updated'), 'current file is not fetched again');

    state.release = 'build two';
    state.served = 'evil';
    const bad = await run();
    assert.equal(bad.code, 0);
    assert.match(bad.out, /sha256 check/);
    assert.equal(onDisk(), 'build one', 'tampered download never replaces the app');

    delete state.served;
    assert.equal((await run(unreachable)).code, 0);
    assert.equal(onDisk(), 'build one');
    assert.equal((await run({ EPHEMERAL_OFFLINE: '1' })).code, 0);
    assert.equal(onDisk(), 'build one');

    state.slow = true;
    const started = Date.now();
    assert.equal((await run()).code, 0);
    assert.ok(Date.now() - started < 5500, 'slow GitHub is cut off');
    assert.equal(onDisk(), 'build one');

    state.slow = false;
    assert.equal((await run()).code, 0);
    assert.equal(onDisk(), 'build two');
    assert.deepEqual(readdirSync(join(home, folder)), ['ephemeral-chat-v3.html'], 'no temp files left');
  });
}

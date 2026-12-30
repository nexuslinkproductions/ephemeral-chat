#!/usr/bin/env node
// Build 03-build/output/ephemeral-chat-v3.html + latest.json AND synchronize website/
// (website/ephemeral-chat-v3.html, website/latest.json, website/app.html) deterministically.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const src = join(here, 'src');
const out = join(here, 'output', 'ephemeral-chat-v3.html');
const manifest = join(here, 'output', 'latest.json');
const webDir = join(root, 'website');

const VERSION = '3.6.0';

// Commit of the last change to the app sources. Committing the built output does not move it, so a
// rebuild stays byte identical. '+dirty' marks a build from uncommitted sources.
function sourceCommit() {
  const git = (...args) => execFileSync('git', ['-C', here, ...args], { encoding: 'utf8' }).trim();
  const paths = ['--', 'src', 'build-v3.mjs', ':(exclude)src/*.test.mjs'];
  try {
    const sha = git('log', '-1', '--format=%H', ...paths).slice(0, 7);
    return sha + (git('status', '--porcelain', ...paths) ? '+dirty' : '');
  } catch (_) {
    return 'unknown';
  }
}
const COMMIT = sourceCommit();

// Concatenation order matters: dependencies first.
const modules = [
  'crypto/core.mjs',
  'crypto/sas.mjs',
  'crypto/fragment.mjs',
  'signal/relay.mjs',
  'ui/qr.mjs',
  'ui/shell.mjs',
  'update.mjs',
  'main.mjs'
];

function stripModule(text) {
  let t = text.replace(/import\s[\s\S]*?from\s*['"][^'"]+['"];?/g, '');
  t = t.replace(/import\s*['"][^'"]+['"];?/g, '');
  t = t.replace(/^\s*export\s+/gm, '');
  return t;
}

const css = readFileSync(join(src, 'styles', 'app.css'), 'utf8');
const body = readFileSync(join(src, 'shell.html'), 'utf8');
const js = modules.map((f) => stripModule(readFileSync(join(src, f), 'utf8'))).join('\n\n');
const BUILD_SHA256 = createHash('sha256').update(VERSION + '\n' + css + '\n' + body + '\n' + js).digest('hex');

const standaloneCsp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; frame-src blob:; object-src blob:; connect-src https: http: blob:; base-uri 'none'; form-action 'none'";
const webAppCsp = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; frame-src blob:; object-src blob:; connect-src 'self' https: http: ws: wss: blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'";

function renderHtml(isWebApp) {
  const csp = isWebApp ? webAppCsp : standaloneCsp;
  const webHeadExtras = isWebApp
    ? `<link rel="icon" type="image/svg+xml" href="./img/triquetra-icon.svg">
<link rel="apple-touch-icon" href="./img/icon-192.png">
<link rel="manifest" href="./manifest.webmanifest">
<meta name="theme-color" content="#0c1219">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`
    : '';
  const webCssLink = isWebApp ? '\n<link rel="stylesheet" href="./eph-v4.css">' : '';
  const webScripts = isWebApp
    ? '\n<script src="./eph-wasm.js"></script>\n<script src="./eph-spake2p.js"></script>\n<script src="./eph-v4.js"></script>'
    : '';

  let bodyHtml = body;
  if (isWebApp) {
    bodyHtml = bodyHtml.replace(
      '    <div class="spacer"></div>',
      '    <span class="v4-pill" id="v4WasmBadge" data-wasm-mode="loading" title="Blood v0.0.22 wasm32 SIMD128 framing status">Loading WASM...</span>\n    <div class="spacer"></div>'
    );
  }

  const page = `<!doctype html>
<html lang="en" data-theme="mineral-dusk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta http-equiv="Cache-Control" content="no-store">
<meta name="color-scheme" content="dark light">
<meta name="referrer" content="no-referrer">
${webHeadExtras ? webHeadExtras + '\n' : ''}<title>Ephemeral Chat</title>
<style>
${css}
</style>${webCssLink}
</head>
${bodyHtml.replace('</body>', () => `<script>\n(function(){\n${js}\n})();\n</script>${webScripts}\n</body>`)}
</html>
`;

  return page
    .replaceAll('__APP_VERSION__', VERSION)
    .replaceAll('__APP_COMMIT__', COMMIT)
    .replaceAll('__APP_BUILD_SHA256__', BUILD_SHA256);
}

const html = renderHtml(false);
writeFileSync(out, html);
const sha256 = createHash('sha256').update(html).digest('hex');
const manifestJson = JSON.stringify({ version: VERSION, commit: COMMIT, sha256 }, null, 2) + '\n';
writeFileSync(manifest, manifestJson);

if (existsSync(webDir)) {
  const webAppHtml = renderHtml(true);
  writeFileSync(join(webDir, 'app.html'), webAppHtml);
  writeFileSync(join(webDir, 'ephemeral-chat-v3.html'), html);
  writeFileSync(join(webDir, 'ephemeral-chat-v3.bin'), html);
  writeFileSync(join(webDir, 'latest.json'), manifestJson);
}

process.stdout.write(`built ${out} (${Buffer.byteLength(html)} bytes, ${VERSION} ${COMMIT}, sha256 ${sha256})\n`);

#!/usr/bin/env node
// Build 03-build/output/ephemeral-chat-v3.html from 03-build/src/.
// Deterministic, no dependencies, inlines CSS and all JS modules into one file.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'src');
const out = join(here, 'output', 'ephemeral-chat-v3.html');
const manifest = join(here, 'output', 'latest.json');

const VERSION = '3.3.0';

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
  // Remove import statements, including multi-line ones, then export keywords.
  let t = text.replace(/import\s[\s\S]*?from\s*['"][^'"]+['"];?/g, '');
  t = t.replace(/import\s*['"][^'"]+['"];?/g, '');
  t = t.replace(/^\s*export\s+/gm, '');
  return t;
}

const css = readFileSync(join(src, 'styles', 'app.css'), 'utf8');
const body = readFileSync(join(src, 'shell.html'), 'utf8');
const js = modules.map((f) => stripModule(readFileSync(join(src, f), 'utf8'))).join('\n\n');
const BUILD_SHA256 = createHash('sha256').update(VERSION + '\n' + css + '\n' + body + '\n' + js).digest('hex');

const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src https: http:; base-uri 'none'; form-action 'none'";

const page = `<!doctype html>
<html lang="en" data-theme="mineral-dusk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta http-equiv="Cache-Control" content="no-store">
<meta name="color-scheme" content="dark light">
<meta name="referrer" content="no-referrer">
<title>Ephemeral Chat</title>
<style>
${css}
</style>
</head>
${body.replace('</body>', () => `<script>\n(function(){\n${js}\n})();\n</script>\n</body>`)}
</html>
`;

const html = page
  .replaceAll('__APP_VERSION__', VERSION)
  .replaceAll('__APP_COMMIT__', COMMIT)
  .replaceAll('__APP_BUILD_SHA256__', BUILD_SHA256);

writeFileSync(out, html);
const sha256 = createHash('sha256').update(html).digest('hex');
writeFileSync(manifest, JSON.stringify({ version: VERSION, commit: COMMIT, sha256 }, null, 2) + '\n');
process.stdout.write(`built ${out} (${Buffer.byteLength(html)} bytes, ${VERSION} ${COMMIT}, sha256 ${sha256})\n`);

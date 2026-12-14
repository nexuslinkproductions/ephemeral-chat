#!/usr/bin/env node
// Build 03-build/output/ephemeral-chat-v3.html from 03-build/src/.
// Deterministic, no dependencies, inlines CSS and all JS modules into one file.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'src');
const out = join(here, 'output', 'ephemeral-chat-v3.html');

// Concatenation order matters: dependencies first.
const modules = [
  'crypto/core.mjs',
  'crypto/sas.mjs',
  'crypto/fragment.mjs',
  'signal/relay.mjs',
  'ui/qr.mjs',
  'ui/shell.mjs',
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

const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src https: http:; base-uri 'none'; form-action 'none'";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta http-equiv="Cache-Control" content="no-store">
<meta name="color-scheme" content="dark">
<meta name="referrer" content="no-referrer">
<title>Ephemeral Chat</title>
<style>
${css}
</style>
</head>
${body.replace('</body>', `<script>\n(function(){\n${js}\n})();\n</script>\n</body>`)}
</html>
`;

writeFileSync(out, html);
process.stdout.write('built ' + out + ' (' + Buffer.byteLength(html) + ' bytes)\n');

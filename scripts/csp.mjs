#!/usr/bin/env node
// Content-Security-Policy, written at build time (runs as `postbuild`).
//
// The site has a few inline scripts it cannot avoid: the pre-paint theme script in Base.astro and small page
// modules Astro inlines. This hashes every inline executable <script> in dist/ (JSON and JSON-LD blocks are data,
// not scripts, and CSP does not apply to them), builds one policy for the whole site, and writes it into
// dist/_headers under `/*`. If this step never runs, the site ships with no CSP rather than a broken one.
//
// One exception, WASM_PATHS below: paths whose pages run a compiled module (WebAssembly) get the same policy with
// 'wasm-unsafe-eval' added to script-src and nothing else widened. Cloudflare joins a header that two matching
// rules both set, and two policies are both enforced, so a second rule could only tighten. Each of those paths
// therefore gets its own block, after `/*`, that first detaches the inherited header (`! Content-Security-Policy`)
// and then sets its complete policy. https://developers.cloudflare.com/pages/configuration/headers/
// Hashes are kept apart the same way: a page under one of those paths adds its inline-script hashes to that
// path's policy only, so adding or changing such a page never changes the policy every other page is served.
// (404.html can be answered at any address, so its hashes go into every policy.)
//
// It fails the build on anything a hash cannot cover: an inline event handler (onclick=) or a javascript: URL.
// Hosts: Cloudflare Web Analytics and Umami (scripts and beacons), the agent ledger (fetch + WebSocket, the home
// harness band), the YouTube no-cookie embed (About video, made on click), and one bus-stop poster hotlinked from
// i.ytimg.com (Zoeb's decision). Add a host here when the site starts loading something new from it.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const COPY = readFileSync(path.join(ROOT, 'src/data/copy.ts'), 'utf8');
const LEDGER = (COPY.match(/ledgerUrl:\s*'(https:\/\/[^']+)'/) || [])[1];

// Paths that may compile WebAssembly: the game's page and the files under it (its database worker is governed by
// the policy served with the worker's own file, so the rule has to cover the folder, not only the page).
const WASM_PATHS = ['/order-in-the-court/*'];
// Cloudflare ignores a _headers line longer than this (the whole line, indent and header name included).
const MAX_LINE = 2000;

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
});

// One hash set per policy: '/*' for the site, and one per WASM_PATHS entry.
const SITE = '/*';
const sets = new Map([SITE, ...WASM_PATHS].map((p) => [p, new Set()]));
const setsFor = (rel) => {
  const url = '/' + rel.split(path.sep).join('/');
  if (url === '/404.html') return [...sets.values()];
  const own = WASM_PATHS.find((p) => url.startsWith(p.slice(0, -1)));
  return [sets.get(own ?? SITE)];
};
const problems = [];
for (const file of walk(DIST)) {
  const html = readFileSync(file, 'utf8');
  const hashSets = setsFor(path.relative(DIST, file));
  for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] || '';
    if (/\ssrc=/.test(attrs)) continue;
    const type = (attrs.match(/\stype="([^"]*)"/) || [])[1];
    if (type && type !== 'module' && type !== 'text/javascript') continue; // application/json, ld+json: data
    if (!m[2].trim()) continue;
    const hash = `'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`;
    for (const set of hashSets) set.add(hash);
  }
  const rel = path.relative(DIST, file);
  for (const m of html.matchAll(/\son[a-z]+="/g)) problems.push(`${rel}: inline event handler ${m[0].trim()}`);
  if (/href="javascript:/i.test(html)) problems.push(`${rel}: javascript: URL`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error('\ncsp: inline handlers or javascript: URLs cannot be allowed by a hash; move them into a script.');
  process.exit(1);
}

const ledger = LEDGER ? [LEDGER, LEDGER.replace(/^https:/, 'wss:')] : [];
const policyFor = (hashes, { wasm = false } = {}) => [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets a page compile a WebAssembly module. It does not allow eval() or new Function().
  `script-src 'self' ${wasm ? "'wasm-unsafe-eval' " : ''}${[...hashes].sort().join(' ')} https://static.cloudflareinsights.com https://cloud.umami.is`,
  "style-src 'self' 'unsafe-inline'", // style="" attributes carry chart geometry; no script can run from CSS
  "img-src 'self' data: https://i.ytimg.com",
  "font-src 'self'",
  "media-src 'self'",
  `connect-src 'self' ${ledger.join(' ')} https://cloudflareinsights.com https://cloud.umami.is https://gateway.umami.is https://api-gateway.umami.dev`,
  'frame-src https://www.youtube-nocookie.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');
const policy = policyFor(sets.get(SITE));

const headersPath = path.join(DIST, '_headers');
let headers = readFileSync(headersPath, 'utf8');
if (!/^\/\*\s*$/m.test(headers)) {
  console.error('csp: dist/_headers has no "/*" block to add the policy to.');
  process.exit(1);
}
// The policy is this script's alone to write. A hand-written one in public/_headers would be joined to it, or would
// sit after the detach below and undo it; a hand-written block for a wasm path could do the same.
const fail = (msg) => {
  console.error(`csp: ${msg}`);
  process.exit(1);
};
if (/^\s*(!\s*)?Content-Security-Policy\s*(:|$)/im.test(headers.replace(/^\s*#.*$/gm, ''))) {
  fail('dist/_headers already sets or detaches Content-Security-Policy (public/_headers has one, or this script already ran on this build); only this script writes it, once.');
}
for (const p of WASM_PATHS) {
  if (!/^\/[\w\-/]+\/\*$/.test(p)) fail(`WASM_PATHS entry "${p}" must look like /folder/* (one splat, at the end).`);
  if (headers.split('\n').some((l) => l.trim() === p)) fail(`public/_headers already has a "${p}" block; this script writes that block. Put other headers for those files under a different path.`);
}
headers = headers.replace(/^(\/\*\s*\n)/m, `$1  Content-Security-Policy: ${policy}\n`);
// Appended last: Cloudflare applies rules in file order, and a detach only removes what earlier rules added.
if (!headers.endsWith('\n')) headers += '\n';
for (const p of WASM_PATHS) {
  headers += `${p}\n  ! Content-Security-Policy\n  Content-Security-Policy: ${policyFor(sets.get(p), { wasm: true })}\n`;
}
const long = headers.split('\n').filter((l) => l.length > MAX_LINE);
if (long.length) {
  fail(`a _headers line is ${long[0].length} characters; Cloudflare's limit is ${MAX_LINE} and it would drop the line: "${long[0].slice(0, 60)}..."`);
}
writeFileSync(headersPath, headers);
console.log(`csp: wrote a policy with ${sets.get(SITE).size} inline-script hash(es) into dist/_headers`);
for (const p of WASM_PATHS) {
  console.log(`csp: ${p} detaches it and sets its own: 'wasm-unsafe-eval' and ${sets.get(p).size} inline-script hash(es)`);
}

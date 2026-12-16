#!/usr/bin/env node
// Tell IndexNow (Bing, and through it Copilot, DuckDuckGo, Yandex, Seznam, Naver) which pages changed.
//
// A page counts as changed when its last-changed date changed: the same date the sitemap prints
// (src/data/lastmod.json, or a note's date in src/data/notes.ts; see scripts/lib/lastmod.mjs).
// So bumping a page's date is what announces it. Nothing is announced for a page whose date did not move.
//
//   node scripts/indexnow.mjs --before <git sha>   pages whose date differs between that commit and the working tree
//   node scripts/indexnow.mjs --all                every page in the live sitemap (first run, or after a long gap)
//   add --dry-run to print the list and send nothing
//
// Before sending, it waits until the live sitemap shows the new dates, so a search engine that
// fetches the page straight away gets the new version and not the old deploy.
//
// The key is public by design: IndexNow checks that https://www.zoebnomi.com/<key>.txt holds the same
// string. It is not a secret and proves only that the sender controls this host.
//
// No dependencies. Needs Node 18+ (fetch) and git. Run from the repo root or anywhere inside it.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLastmodMap } from './lib/lastmod.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'www.zoebnomi.com';
const ORIGIN = `https://${HOST}`;
const KEY = 'b7e3e7a1404a5757757d9d52e4c04b42';
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const SITEMAP = `${ORIGIN}/sitemap-0.xml`;
const WAIT_MINUTES = 15; // a Cloudflare Pages deploy of this site takes 2 to 4 minutes
const POLL_SECONDS = 20;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dryRun = flag('--dry-run');

const fail = (msg) => {
  console.error(`indexnow: ${msg}`);
  process.exit(1);
};

const keyFile = path.join(ROOT, 'public', `${KEY}.txt`);
if (!existsSync(keyFile) || readFileSync(keyFile, 'utf8').trim() !== KEY) {
  fail(`public/${KEY}.txt is missing or does not hold the key`);
}

const read = (rel) => {
  try {
    return readFileSync(path.join(ROOT, rel), 'utf8');
  } catch {
    return '';
  }
};
const readAt = (sha, rel) => {
  try {
    return execFileSync('git', ['show', `${sha}:${rel}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return ''; // the file did not exist at that commit
  }
};

// Live sitemap as a map of full URL -> YYYY-MM-DD ('' when the entry has no date).
async function liveSitemap() {
  const res = await fetch(SITEMAP, { headers: { 'cache-control': 'no-cache' } });
  if (!res.ok) throw new Error(`${SITEMAP} answered ${res.status}`);
  const xml = await res.text();
  const out = new Map();
  for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)) {
    out.set(m[1], (m[2] || '').slice(0, 10));
  }
  return out;
}

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

let urls = [];
let expected = new Map(); // full URL -> the date the live sitemap must show before we send

if (flag('--all')) {
  const live = await liveSitemap();
  urls = [...live.keys()];
} else {
  const before = value('--before');
  if (!before) fail('give --before <git sha> or --all');
  try {
    execFileSync('git', ['cat-file', '-e', `${before}^{commit}`], { cwd: ROOT, stdio: 'ignore' });
  } catch {
    fail(`commit ${before} is not in this clone (a shallow checkout? fetch more history)`);
  }
  const was = buildLastmodMap(readAt(before, 'src/data/lastmod.json'), readAt(before, 'src/data/notes.ts'));
  const now = buildLastmodMap(read('src/data/lastmod.json'), read('src/data/notes.ts'));
  for (const [route, date] of Object.entries(now)) {
    if (was[route] !== date) expected.set(`${ORIGIN}${route}`, date);
  }
  urls = [...expected.keys()];
}

if (urls.length === 0) {
  console.log('indexnow: no page changed its date; nothing to announce');
  process.exit(0);
}

console.log(`indexnow: ${urls.length} page(s) to announce`);
for (const u of urls) console.log(`  ${u}${expected.get(u) ? `  (${expected.get(u)})` : ''}`);
if (dryRun) {
  console.log('indexnow: dry run, nothing sent');
  process.exit(0);
}

// Wait for the deploy: every changed page must be in the live sitemap with its new date.
if (expected.size) {
  const deadline = Date.now() + WAIT_MINUTES * 60 * 1000;
  for (;;) {
    let waiting = [];
    try {
      const live = await liveSitemap();
      waiting = [...expected].filter(([u, d]) => live.get(u) !== d).map(([u]) => u);
    } catch (e) {
      waiting = [`(sitemap not readable: ${e.message})`];
    }
    if (waiting.length === 0) break;
    if (Date.now() > deadline) {
      // A dated route that is not in the sitemap (a filtered stub, a page that does not build) lands here too.
      fail(`after ${WAIT_MINUTES} minutes the live sitemap still does not show the new date for:\n  ${waiting.join('\n  ')}\nRe-run this job once the deploy is live.`);
    }
    console.log(`indexnow: waiting for the deploy (${waiting.length} page(s) not live yet)`);
    await sleep(POLL_SECONDS);
  }
}

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList: urls }),
});
// 200 = accepted; 202 = accepted, key check still pending. Anything else is a refusal.
if (res.status !== 200 && res.status !== 202) {
  fail(`${ENDPOINT} answered ${res.status} ${res.statusText}: ${(await res.text()).slice(0, 300)}`);
}
console.log(`indexnow: sent ${urls.length} page(s); the service answered ${res.status}`);

// Unit tests for functions/_lib/feedback.mjs (POST /api/feedback): validation, the Google encoding, the
// same-origin rule, the honeypot, the rate limit and the forward. fetch and the edge cache are fakes, so
// nothing here ever reaches Google. When dist/ exists (after `npm run build`), it also checks that the
// built form on both pages has a label for every field.
//
// Run: node scripts/test-feedback.mjs   (part of `npm test`)

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, encodeForGoogle, handleFeedback, allowPost, ENTRY, FORM_URL, RATE_LIMIT } from '../functions/_lib/feedback.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures += 1;
    console.error(`[FAIL] ${msg}`);
  } else {
    console.log(`[PASS] ${msg}`);
  }
}

const good = {
  name: 'Ada',
  email: 'ada@example.com',
  rating: '4',
  source: 'game-end',
  linkedin: 'https://www.linkedin.com/in/ada',
  thoughts: 'Liked it.',
  contact_ok: 'yes',
  result: 'won',
};

/** A Map-backed stand-in for caches.default. */
function fakeCache() {
  const m = new Map();
  return {
    store: m,
    async match(k) {
      const v = m.get(String(k));
      return v ? new Response(v) : undefined;
    },
    async put(k, res) {
      m.set(String(k), await res.text());
    },
  };
}

/** A fetch that records calls and answers with the given status; never touches the network. */
function fakeFetch(status = 200) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return new Response(null, { status });
  };
  fn.calls = calls;
  return fn;
}

const HOST = 'https://www.zoebnomi.com';
function req({ method = 'POST', body = good, origin = HOST, type = 'json', ip = '203.0.113.7', referer = `${HOST}/order-in-the-court/` } = {}) {
  const headers = new Headers();
  if (origin) headers.set('Origin', origin);
  if (ip) headers.set('CF-Connecting-IP', ip);
  if (referer) headers.set('Referer', referer);
  let payload;
  if (method !== 'GET' && method !== 'HEAD') {
    if (type === 'json') {
      headers.set('Content-Type', 'application/json');
      headers.set('Accept', 'application/json');
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    } else {
      headers.set('Content-Type', 'application/x-www-form-urlencoded');
      payload = new URLSearchParams(body).toString();
    }
  }
  return new Request(`${HOST}/api/feedback`, { method, headers, body: payload });
}

async function main() {
  // ---------- validate ----------
  assert(validate(good).ok, 'a complete, valid body passes');
  const min = validate({ name: 'A', email: 'a@b.co', rating: 1, source: 'builds' });
  assert(min.ok && min.data.contact_ok === 'no' && min.data.linkedin === '' && min.data.result === '', 'optional fields may be missing; a missing contact_ok counts as "no"');
  assert(validate({ ...good, rating: 5 }).ok, 'rating may arrive as a number');
  assert(validate({ ...good, name: '  Ada  ' }).data?.name === 'Ada', 'name is trimmed');

  const bad = [
    [{ name: '' }, 'invalid_name', 'empty name'],
    [{ name: '   ' }, 'invalid_name', 'blank name'],
    [{ name: 'x'.repeat(101) }, 'invalid_name', 'name over 100'],
    [{ email: 'not-an-email' }, 'invalid_email', 'email without @'],
    [{ email: 'a b@c.de' }, 'invalid_email', 'email with a space'],
    [{ email: `${'a'.repeat(190)}@example.com` }, 'invalid_email', 'email over 200'],
    [{ rating: '0' }, 'invalid_rating', 'rating 0'],
    [{ rating: '6' }, 'invalid_rating', 'rating 6'],
    [{ rating: '4.5' }, 'invalid_rating', 'rating 4.5'],
    [{ rating: '' }, 'invalid_rating', 'rating missing'],
    [{ source: 'home' }, 'invalid_source', 'unknown source'],
    [{ linkedin: 'http://www.linkedin.com/in/ada' }, 'invalid_linkedin', 'linkedin over http'],
    [{ linkedin: 'https://linkedin.com.evil.example/in/ada' }, 'invalid_linkedin', 'linkedin on a look-alike host'],
    [{ linkedin: 'https://evil.example/?u=linkedin.com' }, 'invalid_linkedin', 'linkedin on another host'],
    [{ linkedin: 'https://user:pw@www.linkedin.com/in/ada' }, 'invalid_linkedin', 'linkedin with credentials'],
    [{ linkedin: 'linkedin.com/in/ada' }, 'invalid_linkedin', 'linkedin without a scheme'],
    [{ linkedin: `https://www.linkedin.com/in/${'a'.repeat(200)}` }, 'invalid_linkedin', 'linkedin over 200'],
    [{ thoughts: 'x'.repeat(2001) }, 'invalid_thoughts', 'thoughts over 2000'],
    [{ contact_ok: 'maybe' }, 'invalid_contact_ok', 'contact_ok not yes/no'],
    [{ result: 'draw' }, 'invalid_result', 'unknown result'],
  ];
  for (const [patch, code, what] of bad) {
    const r = validate({ ...good, ...patch });
    assert(!r.ok && r.error === code, `rejects ${what} (${code})`);
  }
  assert(validate({ ...good, linkedin: 'https://linkedin.com/in/ada' }).ok, 'linkedin.com without www passes');
  assert(validate({ ...good, thoughts: 'a\r\n'.repeat(700) }).ok, 'CRLF line breaks count as one character');
  assert(validate({ ...good, result: 'not played' }).ok, 'result "not played" passes');

  // ---------- encodeForGoogle ----------
  const enc = new URLSearchParams(encodeForGoogle(validate(good).data));
  assert(Object.values(ENTRY).every((id) => enc.has(id)), 'every Google entry id is in the body');
  assert(enc.get('entry.106370492') === 'Ada' && enc.get('entry.1584082345') === 'ada@example.com', 'name and email map to their entries');
  assert(enc.get('entry.626504706') === '4' && enc.get('entry.1474086415') === 'game-end', 'rating (as text) and source map');
  assert(enc.get('entry.560777570') === good.linkedin && enc.get('entry.1362579087') === 'Liked it.', 'linkedin and thoughts map');
  assert(enc.get('entry.562831516') === 'yes' && enc.get('entry.1543423075') === 'won', 'contact_ok and result map');

  // ---------- handler ----------
  {
    const f = fakeFetch(200);
    const res = await handleFeedback(req(), { fetch: f, cache: fakeCache() });
    const out = await res.json();
    assert(res.status === 200 && out.ok === true, 'valid JSON post -> 200 {ok:true}');
    assert(f.calls.length === 1 && f.calls[0].url === FORM_URL, 'forwards once, to the Google Form');
    assert(f.calls[0].init.method === 'POST' && f.calls[0].init.redirect === 'manual', 'forward is a POST with redirect: manual');
    assert(f.calls[0].init.headers['Content-Type'] === 'application/x-www-form-urlencoded', 'forward is form-encoded');
  }
  {
    const res = await handleFeedback(req(), { fetch: fakeFetch(302), cache: fakeCache() });
    assert(res.status === 200, 'Google answering 3xx counts as success');
  }
  {
    const res = await handleFeedback(req(), { fetch: fakeFetch(500), cache: fakeCache() });
    const out = await res.json();
    assert(res.status === 502 && out.error === 'upstream', 'Google answering 500 -> 502 upstream');
  }
  {
    const boom = async () => {
      throw new Error('offline');
    };
    const res = await handleFeedback(req(), { fetch: boom, cache: fakeCache() });
    assert(res.status === 502, 'Google unreachable -> 502');
  }
  {
    const f = fakeFetch();
    const res = await handleFeedback(req({ method: 'GET' }), { fetch: f, cache: fakeCache() });
    assert(res.status === 405 && res.headers.get('Allow') === 'POST' && f.calls.length === 0, 'GET -> 405 with Allow: POST');
  }
  {
    const f = fakeFetch();
    const r1 = await handleFeedback(req({ origin: 'https://evil.example' }), { fetch: f, cache: fakeCache() });
    const r2 = await handleFeedback(req({ origin: null }), { fetch: f, cache: fakeCache() });
    assert(r1.status === 403 && r2.status === 403 && f.calls.length === 0, 'another origin, or none -> 403, nothing sent');
  }
  {
    const f = fakeFetch();
    const res = await handleFeedback(req({ body: { ...good, website: 'http://spam.example' } }), { fetch: f, cache: fakeCache() });
    const out = await res.json();
    assert(res.status === 200 && out.ok === true && f.calls.length === 0, 'honeypot filled -> 200 quietly, nothing sent');
  }
  {
    const f = fakeFetch();
    const res = await handleFeedback(req({ body: { ...good, email: 'nope' } }), { fetch: f, cache: fakeCache() });
    const out = await res.json();
    assert(res.status === 400 && out.error === 'invalid_email' && f.calls.length === 0, 'invalid field -> 400 with its code, nothing sent');
  }
  {
    const res = await handleFeedback(req({ body: '{not json' }), { fetch: fakeFetch(), cache: fakeCache() });
    assert(res.status === 400 && (await res.json()).error === 'bad_body', 'unreadable JSON -> 400 bad_body');
  }
  {
    const res = await handleFeedback(req({ body: { ...good, thoughts: 'x'.repeat(20000) } }), { fetch: fakeFetch(), cache: fakeCache() });
    assert(res.status === 413, 'a body over 16 KB -> 413');
  }

  // ---------- no-script form post ----------
  {
    const f = fakeFetch(200);
    const form = { ...good };
    delete form.contact_ok; // an unticked checkbox sends nothing
    const res = await handleFeedback(req({ type: 'form', body: form }), { fetch: f, cache: fakeCache() });
    assert(res.status === 303 && res.headers.get('Location') === `${HOST}/order-in-the-court/#feedback-sent`, 'form post -> 303 back to the page at #feedback-sent');
    assert(new URLSearchParams(f.calls[0].init.body).get(ENTRY.contact_ok) === 'no', 'form post without the checkbox forwards contact_ok "no"');
  }
  {
    const res = await handleFeedback(req({ type: 'form', body: { ...good, rating: '9' } }), { fetch: fakeFetch(), cache: fakeCache() });
    assert(res.status === 303 && res.headers.get('Location').endsWith('/order-in-the-court/#feedback-error'), 'invalid form post -> 303 to #feedback-error');
  }
  {
    const res = await handleFeedback(req({ type: 'form', referer: 'https://evil.example/x' }), { fetch: fakeFetch(), cache: fakeCache() });
    assert(res.headers.get('Location') === `${HOST}/#feedback-sent`, 'a foreign Referer is never a redirect target');
  }

  // ---------- rate limit ----------
  {
    const cache = fakeCache();
    const f = fakeFetch(200);
    const statuses = [];
    for (let i = 0; i < RATE_LIMIT.max + 1; i++) statuses.push((await handleFeedback(req(), { fetch: f, cache })).status);
    assert(statuses.slice(0, RATE_LIMIT.max).every((s) => s === 200), `first ${RATE_LIMIT.max} posts from one IP pass`);
    const last = await handleFeedback(req(), { fetch: f, cache });
    assert(statuses[RATE_LIMIT.max] === 429 && last.status === 429 && (await last.json()).error === 'rate_limited', 'the next one -> 429 rate_limited');
    assert(f.calls.length === RATE_LIMIT.max, 'nothing over the limit reaches Google');
    const other = await handleFeedback(req({ ip: '198.51.100.9' }), { fetch: f, cache });
    assert(other.status === 200, 'another IP has its own count');
    assert([...cache.store.keys()].every((k) => !k.includes('203.0.113.7')), 'the cache key holds a hash, never the raw IP');
  }
  {
    const cache = fakeCache();
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < RATE_LIMIT.max; i++) await allowPost(req(), cache, t0);
    assert((await allowPost(req(), cache, t0 + 1000)) === false, 'still limited inside the window');
    assert((await allowPost(req(), cache, t0 + RATE_LIMIT.windowSec * 1000 + 1)) === true, 'a new window opens after 10 minutes');
  }
  {
    const res = await handleFeedback(req(), { fetch: fakeFetch(200), cache: null });
    assert(res.status === 200, 'no cache available -> the post still goes through');
  }

  // ---------- built pages: every field has a label (after npm run build) ----------
  const pages = ['dist/order-in-the-court/index.html', 'dist/builds/index.html'];
  if (pages.every((p) => existsSync(path.join(ROOT, p)))) {
    for (const p of pages) {
      const html = readFileSync(path.join(ROOT, p), 'utf8');
      const form = html.match(/<form[^>]*data-feedback[\s\S]*?<\/form>/)?.[0] ?? '';
      assert(form.includes('action="/api/feedback"') && /method="post"/.test(form), `${p}: the form posts to /api/feedback`);
      for (const id of ['feedback-name', 'feedback-email', 'feedback-linkedin', 'feedback-thoughts']) {
        assert(form.includes(`for="${id}"`) && form.includes(`id="${id}"`), `${p}: #${id} has a label`);
      }
      assert((form.match(/type="radio" name="rating"/g) || []).length === 5 && /<legend/.test(form), `${p}: rating is five radios in a fieldset with a legend`);
      assert(/<input type="checkbox" name="contact_ok" value="yes" checked/.test(form), `${p}: the reach-out box is ticked by default`);
      assert(/name="website" tabindex="-1" autocomplete="off"/.test(form) && /class="fb-hp[^"]*" aria-hidden="true"/.test(form), `${p}: the honeypot is hidden and out of the tab order`);
      assert(/role="status"[^>]*aria-live="polite"/.test(html), `${p}: a live status region is present`);
    }
  } else {
    console.log('[SKIP] built-page checks: run npm run build first');
  }

  console.log(`\n${failures === 0 ? 'ALL TESTS PASSED' : `${failures} TEST(S) FAILED`}`);
  if (failures > 0) process.exit(1);
}

main();

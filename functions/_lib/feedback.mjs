// functions/_lib/feedback.mjs
//
// The logic behind POST /api/feedback (functions/api/feedback.ts), kept pure and dependency-free
// so scripts/test-feedback.mjs can run it under plain Node with a mocked fetch and cache.
//
// Imported by:
//   - functions/api/feedback.ts     (Cloudflare Pages Function)
//   - scripts/test-feedback.mjs     (unit tests; never reaches Google)
//
// Flow: method -> same-origin check -> parse (JSON or form-encoded) -> honeypot -> validate ->
// rate limit (5 per IP per 10 min, edge Cache API) -> forward to the Google Form as
// application/x-www-form-urlencoded. Nothing here logs a person's data.

export const FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSd6UvmwTM0L9R0wwqFo4TcOu5Eo1A7iyo4Rr5Su1ZYXoUm4gA/formResponse';

/** Google Form entry ids, one per field (the form id is not a secret). */
export const ENTRY = {
  name: 'entry.106370492',
  email: 'entry.1584082345',
  rating: 'entry.626504706',
  source: 'entry.1474086415',
  linkedin: 'entry.560777570',
  thoughts: 'entry.1362579087',
  contact_ok: 'entry.562831516',
  result: 'entry.1543423075',
};

export const SOURCES = ['game-end', 'builds'];
export const RESULTS = ['won', 'lost', 'not played'];
export const RATE_LIMIT = { max: 5, windowSec: 600 };
const MAX_BODY = 16384;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** No-JS posts land back on the page at the component's own anchors (FeedbackForm.astro). */
export const ANCHOR_SENT = '#feedback-sent';
export const ANCHOR_ERROR = '#feedback-error';

const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/**
 * Validate a raw body object. Returns { ok: true, data } or { ok: false, error }.
 * Strings are trimmed and line breaks normalised to \n before length checks.
 * A missing contact_ok counts as "no": an unticked checkbox sends nothing in a plain form post.
 */
export function validate(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const clean = (k) => str(r[k]).replace(/\r\n?/g, '\n').trim();

  const name = clean('name');
  if (name.length < 1 || name.length > 100) return { ok: false, error: 'invalid_name' };

  const email = clean('email');
  if (email.length > 200 || !EMAIL_RE.test(email)) return { ok: false, error: 'invalid_email' };

  const rating = clean('rating');
  if (!/^[1-5]$/.test(rating)) return { ok: false, error: 'invalid_rating' };

  const source = clean('source');
  if (!SOURCES.includes(source)) return { ok: false, error: 'invalid_source' };

  const linkedin = clean('linkedin');
  if (linkedin) {
    if (linkedin.length > 200) return { ok: false, error: 'invalid_linkedin' };
    let u;
    try {
      u = new URL(linkedin);
    } catch {
      return { ok: false, error: 'invalid_linkedin' };
    }
    if (u.protocol !== 'https:' || !['linkedin.com', 'www.linkedin.com'].includes(u.hostname) || u.username || u.password) {
      return { ok: false, error: 'invalid_linkedin' };
    }
  }

  const thoughts = clean('thoughts');
  if (thoughts.length > 2000) return { ok: false, error: 'invalid_thoughts' };

  const contact_ok = clean('contact_ok') || 'no';
  if (!['yes', 'no'].includes(contact_ok)) return { ok: false, error: 'invalid_contact_ok' };

  const result = clean('result');
  if (result && !RESULTS.includes(result)) return { ok: false, error: 'invalid_result' };

  return { ok: true, data: { name, email, rating, source, linkedin, thoughts, contact_ok, result } };
}

/** The url-encoded body Google expects, one entry per field. */
export function encodeForGoogle(data) {
  const p = new URLSearchParams();
  for (const [k, id] of Object.entries(ENTRY)) p.append(id, data[k] ?? '');
  return p.toString();
}

/** Same origin only: the Origin header's host must equal the request's host. */
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** Parse a JSON or form-encoded body into a plain object; null when it cannot be read. */
export async function parseBody(request) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) return { tooLarge: true };
  const text = await request.text();
  if (text.length > MAX_BODY) return { tooLarge: true };
  if (type.includes('application/json')) {
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && !Array.isArray(v) ? { body: v } : { body: null };
    } catch {
      return { body: null };
    }
  }
  if (type.includes('application/x-www-form-urlencoded')) {
    const p = new URLSearchParams(text);
    const o = {};
    // A repeated field keeps its last value.
    for (const [k, v] of p) o[k] = v;
    return { body: o };
  }
  return { body: null };
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fixed-window counter on the edge cache. The entry holds {n, start}; its TTL is what is left
 * of the window, so it expires when the window ends. Per data centre and not atomic: light, by design.
 * Returns true when this post is allowed (and counts it).
 */
export async function allowPost(request, cache, now = Date.now()) {
  if (!cache) return true;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `${new URL(request.url).origin}/api/feedback/__rate/${await sha256Hex(`feedback:${ip}`)}`;
  let n = 0;
  let start = now;
  try {
    const hit = await cache.match(key);
    if (hit) {
      const v = await hit.json();
      if (typeof v?.n === 'number' && typeof v?.start === 'number' && now - v.start < RATE_LIMIT.windowSec * 1000) {
        n = v.n;
        start = v.start;
      }
    }
  } catch {
    // An unreadable entry starts a new window.
  }
  if (n >= RATE_LIMIT.max) return false;
  const left = Math.max(1, Math.ceil(RATE_LIMIT.windowSec - (now - start) / 1000));
  try {
    await cache.put(
      key,
      new Response(JSON.stringify({ n: n + 1, start }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${left}` },
      })
    );
  } catch {
    // The limit is best effort; a failed write never blocks a real post.
  }
  return true;
}

const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });

/** A no-JS post goes back to the page it came from (same origin only), at the sent or error anchor. */
function backTo(request, anchor) {
  const here = new URL(request.url);
  let path = '/';
  const ref = request.headers.get('Referer');
  if (ref) {
    try {
      const u = new URL(ref);
      if (u.host === here.host) path = u.pathname;
    } catch {
      // keep "/"
    }
  }
  return new Response(null, { status: 303, headers: { Location: `${here.origin}${path}${anchor}`, 'Cache-Control': 'no-store' } });
}

/**
 * Handle one request. deps: { fetch, cache } (cache may be null; tests pass a fake).
 * The browser script posts JSON and gets JSON; a plain form post gets a 303 back to the page.
 */
export async function handleFeedback(request, deps) {
  const accept = (request.headers.get('Accept') || '').toLowerCase();
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  const wantsJson = type.includes('application/json') || accept.includes('application/json');
  const fail = (status, error) => (wantsJson ? json(status, { ok: false, error }) : backTo(request, ANCHOR_ERROR));
  const done = () => (wantsJson ? json(200, { ok: true }) : backTo(request, ANCHOR_SENT));

  if (request.method !== 'POST') return json(405, { ok: false, error: 'method' }, { Allow: 'POST' });
  if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin' });

  const parsed = await parseBody(request);
  if (parsed.tooLarge) return fail(413, 'too_large');
  if (!parsed.body) return fail(400, 'bad_body');

  // Honeypot: a filled "website" field is a bot. Answer as if it worked and send nothing.
  if (str(parsed.body.website).trim() !== '') return done();

  const v = validate(parsed.body);
  if (!v.ok) return fail(400, v.error);

  if (!(await allowPost(request, deps.cache))) return fail(429, 'rate_limited');

  try {
    const res = await deps.fetch(FORM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encodeForGoogle(v.data),
      redirect: 'manual',
    });
    if (res.status === 200 || (res.status >= 300 && res.status < 400)) return done();
    console.log(`feedback: upstream answered ${res.status}`);
    return fail(502, 'upstream');
  } catch {
    console.log('feedback: upstream unreachable');
    return fail(502, 'upstream');
  }
}

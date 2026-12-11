// functions/api/feedback.ts
//
// POST /api/feedback — Cloudflare Pages Function.
//
// Takes the feedback form on /order-in-the-court/ and /builds/ (src/components/FeedbackForm.astro)
// and forwards it, server side, to a Google Form as application/x-www-form-urlencoded, so the
// browser only ever talks to this site (the CSP keeps connect-src and form-action at 'self').
//
// No secrets, no env vars: the Google Form id is public by design (it is in every form link).
//
// Accepts JSON (the page script) or form-encoded (no script) from the same origin only: the
// Origin header's host must match the request host, else 403. Any method but POST is 405.
// Validation, the honeypot, the rate limit and the forward live in functions/_lib/feedback.mjs,
// which scripts/test-feedback.mjs tests with a mocked fetch.
//
// Rate limit: at most 5 posts per IP per 10 minutes, counted in Cloudflare's edge Cache API
// (`caches.default`), keyed on a SHA-256 of CF-Connecting-IP, never the raw address. Per data
// centre and best effort; over the limit -> 429.
//
// Answers: JSON {ok:true} or {ok:false, error:"<code>"} with a matching status for the script;
// a plain form post gets a 303 back to the page it came from, at #feedback-sent or #feedback-error.
// Nothing logged here carries the person's data (only Google's status code on a failure).

import { handleFeedback } from '../_lib/feedback.mjs';

export const onRequest: PagesFunction = async (context) =>
  handleFeedback(context.request, { fetch: (input: RequestInfo, init?: RequestInit) => fetch(input, init), cache: caches.default });

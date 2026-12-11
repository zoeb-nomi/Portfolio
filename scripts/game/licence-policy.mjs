// The allowed licences for the game's page and notices, and the recorded exceptions. Shared by libraries.mjs and
// notices.mjs so the page and the notices file can never disagree.
//
// Allowed (the owner's list): MIT, ISC, BSD (2 and 3 clause), Apache-2.0, Zlib, CC0, OFL, Python-2.0, BlueOak.
// MPL-2.0 is allowed for development tools only (nothing of it reaches a visitor).
// An SPDX expression "A OR B" passes when either side is allowed; "A AND B" needs both.
// Anything else needs an entry in EXCEPTIONS below: a named package, the licence, whether it ships, and why. An
// exception is a decision for the owner, not a pass: notices.mjs prints every one it used.

const ALLOWED = [/^MIT$/i, /^ISC$/i, /^BSD(-[0-9]-Clause)?$/i, /^Apache-2\.0$/i, /^Zlib$/i, /^CC0(-1\.0)?$/i, /^OFL(-1\.1)?$/i, /^Python-2\.0$/i, /^BlueOak(-1\.0\.0)?$/i];
const TOOLS_ONLY = [/^MPL-2\.0$/i];

// name -> { licence (as the package states it), ships (true if it reaches a visitor), reason }
export const EXCEPTIONS = {
  tslib: { licence: '0BSD', ships: true, reason: '0BSD is a public-domain-style licence, more permissive than BSD; it is not on the owner\'s list by name. Compiled helper code from TypeScript, inside the game, laptop and court bundles. Needs the owner\'s yes, or a different build setting.' },
  gsap: { licence: 'custom', ships: true, reason: 'GSAP\'s "Standard no-charge licence": free to use, including on a public site, but not open source. The site already ships GSAP (3.12.5). The page says so and does not call it open source.' },
  'webgl-constants': { licence: 'MIT*', ships: true, reason: 'Its LICENSE file is the MIT licence; the package.json field is empty, so the checker marks it with a star.' },
  '@img/sharp-libvips-darwin-arm64': { licence: 'LGPL-3.0-or-later', ships: false, reason: 'The image library under sharp, linked at run time. Used on this Mac to make the documents and the poster; never shipped to a visitor.' },
  '@modelcontextprotocol/server-filesystem': { licence: 'custom', ships: false, reason: 'Left installed in the pipeline folder by the connector proof; it is not a dependency in any package.json and nothing ships it.' },
  argparse: { licence: 'PSF-2.0', ships: false, reason: 'The Python Software Foundation licence, a close cousin of Python-2.0 on the list. Under the pipeline only; never shipped.' },
  'big-integer': { licence: 'Unlicense', ships: false, reason: 'Public domain dedication. Under the pipeline only; never shipped.' },
  sylvester: { licence: 'MIT*', ships: false, reason: 'MIT, with the licence stated in a file only. Under the pipeline only; never shipped.' },
};

const splitExpr = (s) => s.replace(/^\(|\)$/g, '').trim();

const isAllowedOne = (l, tool) => ALLOWED.some((r) => r.test(l)) || (tool && TOOLS_ONLY.some((r) => r.test(l)));

/** Does an SPDX-style expression pass? */
export function licenceOk(expr, { tool = false } = {}) {
  const e = splitExpr(String(expr));
  if (/\sOR\s/.test(e)) return e.split(/\s+OR\s+/).some((p) => licenceOk(p, { tool }));
  if (/\sAND\s/.test(e)) return e.split(/\s+AND\s+/).every((p) => licenceOk(p, { tool }));
  return isAllowedOne(e.trim(), tool);
}

/** { ok, note }: ok when allowed, or when a recorded exception covers this package and licence. */
export function checkLicence(expr, { name, version, shipped, tool }) {
  if (licenceOk(expr, { tool })) return { ok: true };
  const ex = EXCEPTIONS[name];
  const raw = String(expr);
  const matches = ex && (raw.startsWith(ex.licence) || (ex.licence === 'custom' && /custom|standard/i.test(raw)));
  if (matches) return { ok: true, note: ex.reason, exception: { name, version, licence: raw, ships: ex.ships, reason: ex.reason } };
  return { ok: false };
}

/** The licence as a visitor should read it. */
export function displayLicence(raw) {
  const s = String(raw);
  if (/standard 'no charge'|standard-license/i.test(s)) return 'GSAP Standard License (free to use; not open source)';
  if (/^MIT\*$/.test(s)) return 'MIT';
  return s;
}

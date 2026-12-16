// One place that works out each route's last-changed date (path -> YYYY-MM-DD).
// Used by astro.config.mjs (the sitemap's <lastmod>) and scripts/indexnow.mjs (which pages to announce).
//
//   src/data/lastmod.json   the hand-kept map; a route listed here always wins
//   src/data/notes.ts       every note carries its own date, used when lastmod.json has no entry for it
//
// Both arguments are file contents (strings), so the same function works on the working tree
// and on an older commit read with `git show`.

export function buildLastmodMap(lastmodJsonText, notesSourceText) {
  let map = {};
  try {
    map = JSON.parse(lastmodJsonText || '{}');
  } catch {
    map = {};
  }
  const notes = notesSourceText || '';
  for (const m of notes.matchAll(/slug:\s*'([a-z0-9-]+)',\s*\n\s*date:\s*'(\d{4}-\d{2}-\d{2})'/g)) {
    const route = `/notes/${m[1]}/`;
    if (!map[route]) map[route] = m[2];
  }
  return map;
}

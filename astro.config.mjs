import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFileSync } from 'node:fs';

// Optional per-route lastmod map (path -> YYYY-MM-DD). Routes not listed get
// no lastmod at all (never the build date).
let lastmodMap = {};
try {
  lastmodMap = JSON.parse(readFileSync(new URL('./src/data/lastmod.json', import.meta.url), 'utf8'));
} catch {
  lastmodMap = {};
}

// Notes carry their own date in src/data/notes.ts. Use it as the note's lastmod unless
// lastmod.json names one, so a new note never ships without a date in the sitemap.
try {
  const notesSrc = readFileSync(new URL('./src/data/notes.ts', import.meta.url), 'utf8');
  for (const m of notesSrc.matchAll(/slug:\s*'([a-z0-9-]+)',\s*\n\s*date:\s*'(\d{4}-\d{2}-\d{2})'/g)) {
    const route = `/notes/${m[1]}/`;
    if (!lastmodMap[route]) lastmodMap[route] = m[2];
  }
} catch {
  // No notes file: the map stays as lastmod.json wrote it.
}

export default defineConfig({
  site: 'https://www.zoebnomi.com',
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    sitemap({
      // Old-URL stubs (redirect fallbacks) are noindex and never listed.
      filter: (page) => !['/evals/', '/work/', '/notes/', '/shipping/'].some((p) => new URL(page).pathname === p),
      serialize(item) {
        const pathname = new URL(item.url).pathname;
        // No lastmod entry -> omit it rather than claim the build date.
        if (lastmodMap[pathname]) item.lastmod = new Date(lastmodMap[pathname]).toISOString();
        return item;
      },
    }),
  ],
  build: {
    format: 'directory',
  },
});

import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFileSync } from 'node:fs';
import { buildLastmodMap } from './scripts/lib/lastmod.mjs';

// Per-route lastmod map (path -> YYYY-MM-DD) from src/data/lastmod.json, with each note's own date
// from src/data/notes.ts as the fallback. Routes not listed get no lastmod at all (never the build date).
// scripts/indexnow.mjs reads the same map to decide which pages to announce to search engines.
const readOrEmpty = (rel) => {
  try {
    return readFileSync(new URL(rel, import.meta.url), 'utf8');
  } catch {
    return '';
  }
};
const lastmodMap = buildLastmodMap(readOrEmpty('./src/data/lastmod.json'), readOrEmpty('./src/data/notes.ts'));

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

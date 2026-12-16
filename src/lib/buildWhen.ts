import lastmod from '../data/lastmod.json';
import type { BuildEntry } from '../data/copy';
import { formatDate } from './formatDate';
import { shipIso } from './shipDate';

/**
 * The two dates a build is sorted by on /builds/, and the one printed on its row.
 * `shipped` is when it went live (a month-only date counts as the 1st, for order only).
 * `updated` is the later of that and the last-changed date of its own page on this site
 * (src/data/lastmod.json, the same date the sitemap prints), so a build with a new wave of
 * results rises to the top without its ship date being rewritten.
 */
export function buildWhen(b: BuildEntry) {
  const shipText = (b.shippedOn ?? b.shippedBeforeLedger ?? '').split(', ')[0];
  const shipped = shipIso(shipText);
  const page = b.primary.href.startsWith('/') ? (lastmod as Record<string, string>)[b.primary.href] : undefined;
  const changed = Boolean(page && page > shipped);
  const updated = changed && page ? page : shipped;
  return { shipped, updated, changed, text: changed ? formatDate(updated) : shipText };
}

/** Latest update first; two builds with the same date keep the order they are written in. */
export function latestFirst(list: BuildEntry[]): BuildEntry[] {
  return list
    .map((b, i) => ({ b, i, d: buildWhen(b).updated }))
    .sort((x, y) => y.d.localeCompare(x.d) || x.i - y.i)
    .map(({ b }) => b);
}

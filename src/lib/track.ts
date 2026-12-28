/**
 * Umami click events for the links that matter (README.md "Traffic tracing").
 * Umami records an event when a clicked element carries data-umami-event="<name>"; extra
 * data-umami-event-<key> attributes become event properties. Spread the result onto an <a>:
 *   <a href={h} {...track(h, 'footer')}>
 * Names are lower-case kebab. Properties never hold personal data: only a place on the page
 * and, for repository links, the repository or package name.
 */
export type TrackLocation = 'header' | 'footer' | 'cta-slab' | 'case-study-code' | 'builds-ledger' | 'about' | 'home' | 'builds';

type Attrs = Record<string, string>;

const REPO_HOSTS = new Set(['github.com', 'www.npmjs.com', 'npmjs.com', 'pypi.org', 'huggingface.co']);

/** The repository or package name for a link to one of Zoeb's repositories or packages, else null. */
export function repoName(href: string): string | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (!REPO_HOSTS.has(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (u.hostname === 'github.com') {
    return parts[0] === 'zoeb-nomi' && parts[1] ? parts[1] : null;
  }
  if (u.hostname.endsWith('npmjs.com')) return parts[0] === 'package' && parts[1] ? parts[1] : null;
  if (u.hostname === 'pypi.org') return parts[0] === 'project' && parts[1] ? parts[1] : null;
  // huggingface.co/zoeb-nomi-hf/<name> or /datasets/zoeb-nomi-hf/<name>
  const i = parts.indexOf('zoeb-nomi-hf');
  return i >= 0 && parts[i + 1] ? parts[i + 1] : null;
}

/** The event name for a link, or null when the link is not one we count. */
export function eventName(href: string, repos: boolean): string | null {
  if (/^mailto:/i.test(href)) return 'cta-email';
  if (/^https:\/\/calendar\.app\.google\//.test(href)) return 'cta-book-call';
  if (/^https:\/\/(www\.)?linkedin\.com\/in\/zoebnomi\/?$/.test(href)) return 'profile-linkedin';
  if (/^https:\/\/github\.com\/zoeb-nomi\/?$/.test(href)) return 'profile-github';
  if (/^https:\/\/(www\.)?x\.com\/zoeb_nomi\/?$/.test(href)) return 'profile-x';
  if (repos && repoName(href)) return 'outbound-repo';
  return null;
}

/**
 * Attributes for one link. `repos` turns on outbound-repo for repository and package links
 * (case-study and build pages only). Returns {} for any other link, so it is safe to spread everywhere.
 */
export function track(href: string, location?: TrackLocation, repos = false): Attrs {
  const name = eventName(href, repos);
  if (!name) return {};
  const attrs: Attrs = { 'data-umami-event': name };
  if (name === 'outbound-repo') attrs['data-umami-event-repo'] = repoName(href) as string;
  if (location) attrs['data-umami-event-location'] = location;
  return attrs;
}

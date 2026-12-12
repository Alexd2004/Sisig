/**
 * Link allow-list for CMS content (MORE-06). This is the real control behind the DATA-10
 * body_md checks, which only reject the common javascript:/vbscript:/data:/file: forms.
 *
 * - `internal`: an app deep link, `sisig://<route>`. The app decides whether it knows the route.
 * - `external`: `http://` or `https://` with a host and no user info, opened in the in-app browser.
 * - `inert`: everything else (mailto:, tel:, javascript:, data:, relative paths, `//host`,
 *   malformed or whitespace-containing URLs). Rendered as plain text, never pressable.
 */
export type LinkTarget =
  { kind: 'internal'; url: string } | { kind: 'external'; url: string } | { kind: 'inert' };

/** A link the reader can press. */
export type ActionableLink = Exclude<LinkTarget, { kind: 'inert' }>;

// Host: DNS labels, or a bracketed IPv6 literal. No user info (`user@`), which only
// serves to disguise the real host.
const HTTP_URL =
  /^(https?):\/\/(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?(?:[/?#][^\s]*)?$/i;
// Path segments may not be `.` or `..`.
const SISIG_URL =
  /^sisig:\/\/[A-Za-z0-9-]+(?:\/(?!\.{1,2}(?:[/?#]|$))[A-Za-z0-9._~%-]+)*\/?(?:\?[^\s#]*)?(?:#[^\s]*)?$/i;
// Control characters, spaces and backslashes are never part of a URL we act on.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARACTERS = /[\x00-\x20\x7f-\x9f\\]/;

export function classifyLink(raw: string): LinkTarget {
  const url = raw.trim();
  if (url === '' || UNSAFE_CHARACTERS.test(url)) {
    return { kind: 'inert' };
  }
  if (HTTP_URL.test(url)) {
    return { kind: 'external', url };
  }
  if (SISIG_URL.test(url)) {
    // Normalise the scheme so route matching does not depend on its case.
    return { kind: 'internal', url: `sisig://${url.slice('sisig://'.length)}` };
  }
  return { kind: 'inert' };
}

/** Images load only over https (CMS images come from public storage buckets). */
export function isAllowedImageSource(raw: string): boolean {
  const target = classifyLink(raw);
  return target.kind === 'external' && /^https:/i.test(target.url);
}

import * as WebBrowser from 'expo-web-browser';
import type { ActionableLink } from '@sisig/ui';

/** The app's tab routes a CMS link may open (sisig://<tab>). */
const TAB_ROUTES: ReadonlySet<string> = new Set(['home', 'order', 'rewards', 'code', 'more']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Maps an internal CMS link (sisig://...) to an expo-router path, or null when the app has
 * no such screen. Query strings and fragments are ignored.
 *
 * TEMPORARY (MORE-06): replace with resolveAppRoute from UXQ-13 once it lands, so CMS links,
 * banners and push notifications share one deep-link table. Until then only the tabs and
 * sisig://item/<uuid> are known; anything else (sisig://offers/<id> has no screen yet)
 * returns null and CmsContent renders it as plain text.
 */
export function deepLinkToHref(url: string): string | null {
  const match = /^sisig:\/\/([^?#]*)/i.exec(url.trim());
  if (!match) {
    return null;
  }
  const segments = match[1].split('/').filter((segment) => segment !== '');
  if (segments.length === 1 && TAB_ROUTES.has(segments[0].toLowerCase())) {
    return `/${segments[0].toLowerCase()}`;
  }
  if (segments.length === 2 && segments[0].toLowerCase() === 'item' && UUID.test(segments[1])) {
    return `/item/${segments[1].toLowerCase()}`;
  }
  return null;
}

export function canOpenInternalLink(url: string): boolean {
  return deepLinkToHref(url) !== null;
}

export interface CmsLinkNavigator {
  push(href: string): void;
}

/**
 * Opens a pressed CMS link: internal links navigate in-app, external (http/https) links
 * open in the in-app browser (SFSafariViewController / Chrome Custom Tabs). CmsContent has
 * already filtered out every other scheme.
 */
export async function openCmsLink(
  link: ActionableLink,
  navigator: CmsLinkNavigator
): Promise<void> {
  if (link.kind === 'internal') {
    const href = deepLinkToHref(link.url);
    if (href !== null) {
      navigator.push(href);
    }
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(link.url);
  } catch {
    // The browser failed to open (for example another one is already showing). Nothing
    // to recover; the reader can press the link again.
  }
}

import * as WebBrowser from 'expo-web-browser';
import { canOpenInternalLink, deepLinkToHref, openCmsLink } from './cms-links';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));

const ITEM_ID = '0b0e7a8a-6a4f-4b55-9d7a-1f2a3b4c5d6e';

describe('deepLinkToHref', () => {
  it.each([
    ['sisig://rewards', '/rewards'],
    ['sisig://home', '/home'],
    ['sisig://order/', '/order'],
    ['sisig://more?from=cms', '/more'],
    ['sisig://code', '/code'],
    [`sisig://item/${ITEM_ID}`, `/item/${ITEM_ID}`],
  ])('maps %s to %s', (url, href) => {
    expect(deepLinkToHref(url)).toBe(href);
    expect(canOpenInternalLink(url)).toBe(true);
  });

  it.each([
    `sisig://offers/${ITEM_ID}`,
    'sisig://item/not-a-uuid',
    'sisig://rewards/extra',
    'sisig://unknown',
    'https://sisig.test/rewards',
    '',
  ])('has no route for %p', (url) => {
    expect(deepLinkToHref(url)).toBeNull();
    expect(canOpenInternalLink(url)).toBe(false);
  });
});

describe('openCmsLink', () => {
  const openBrowserAsync = WebBrowser.openBrowserAsync as jest.Mock;

  beforeEach(() => openBrowserAsync.mockReset());

  it('navigates in-app for internal links', async () => {
    const push = jest.fn();
    await openCmsLink({ kind: 'internal', url: 'sisig://rewards' }, { push });
    expect(push).toHaveBeenCalledWith('/rewards');
    expect(openBrowserAsync).not.toHaveBeenCalled();
  });

  it('ignores internal links with no route', async () => {
    const push = jest.fn();
    await openCmsLink({ kind: 'internal', url: 'sisig://offers/x' }, { push });
    expect(push).not.toHaveBeenCalled();
  });

  it('opens external links in the in-app browser', async () => {
    const push = jest.fn();
    await openCmsLink({ kind: 'external', url: 'https://sisig.test/story' }, { push });
    expect(openBrowserAsync).toHaveBeenCalledWith('https://sisig.test/story');
    expect(push).not.toHaveBeenCalled();
  });

  it('swallows a browser that fails to open', async () => {
    openBrowserAsync.mockRejectedValueOnce(new Error('another browser is open'));
    await expect(
      openCmsLink({ kind: 'external', url: 'https://sisig.test' }, { push: jest.fn() })
    ).resolves.toBeUndefined();
  });
});

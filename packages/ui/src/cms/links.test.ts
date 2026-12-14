import { classifyLink, isAllowedImageSource } from './links';

describe('classifyLink', () => {
  it.each([
    'https://sisig.test',
    'http://sisig.test/menu?x=1#top',
    'HTTPS://Sisig.Test/A',
    'https://www.ubereats.com/ca/store/sisig',
    'https://sisig.test:8443/',
    ' https://sisig.test ',
  ])('opens %s externally', (url) => {
    expect(classifyLink(url)).toEqual({ kind: 'external', url: url.trim() });
  });

  it.each([
    ['sisig://rewards', 'sisig://rewards'],
    [
      'sisig://item/0b0e7a8a-6a4f-4b55-9d7a-1f2a3b4c5d6e',
      'sisig://item/0b0e7a8a-6a4f-4b55-9d7a-1f2a3b4c5d6e',
    ],
    ['SISIG://rewards?tab=offers', 'sisig://rewards?tab=offers'],
  ])('treats %s as an internal deep link', (url, normalised) => {
    expect(classifyLink(url)).toEqual({ kind: 'internal', url: normalised });
  });

  it.each([
    '',
    '   ',
    'mailto:hello@sisig.test',
    'tel:+15555550100',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox',
    'file:///etc/passwd',
    '/relative/path',
    'relative',
    '#anchor',
    '//evil.test',
    'http:/missing-slash.test',
    'https://',
    'https://user:pass@evil.test',
    'https://good.test@evil.test',
    'https://exa mple.test',
    'https://evil.test\\@good.test',
    'ftp://files.test',
    'sisig://',
    'sisig:rewards',
    'sisig://rewards/../../etc',
  ])('makes %p inert', (url) => {
    expect(classifyLink(url)).toEqual({ kind: 'inert' });
  });
});

describe('isAllowedImageSource', () => {
  it('allows only https images', () => {
    expect(isAllowedImageSource('https://cdn.test/a.webp')).toBe(true);
    expect(isAllowedImageSource('http://cdn.test/a.webp')).toBe(false);
    expect(isAllowedImageSource('data:image/png;base64,AAAA')).toBe(false);
    expect(isAllowedImageSource('sisig://rewards')).toBe(false);
    expect(isAllowedImageSource('content-images/a.webp')).toBe(false);
  });
});

import {
  formatDate,
  formatPickupTime,
  formatPoints,
  formatPointsSpoken,
  formatPointsValue,
  formatPrice,
} from './format';
import { setAppLocale } from './instance';

const NBSP = ' ';

// 2026-01-15 18:30 UTC is 11:30 in Edmonton (MST, UTC-7) and 13:30 in Toronto (EST, UTC-5).
const PICKUP = new Date('2026-01-15T18:30:00Z');

describe('formatPoints (moved from packages/ui, THEME-02 cases unchanged)', () => {
  it.each([
    [0, '0 pts'],
    [1, '1 pt'],
    [2, '2 pts'],
    [999, '999 pts'],
    [1250, '1,250 pts'],
    [1000000, '1,000,000 pts'],
    [-1, '-1 pt'],
    [-1250, '-1,250 pts'],
  ])('formats %p as %p', (points, expected) => {
    expect(formatPoints(points)).toBe(expected);
  });

  it('spells out the unit for screen readers', () => {
    expect(formatPointsSpoken(1250)).toBe('1,250 points');
    expect(formatPointsSpoken(1)).toBe('1 point');
    expect(formatPointsSpoken(-1)).toBe('-1 point');
  });

  it('formats the bare value with en-CA grouping', () => {
    expect(formatPointsValue(12500)).toBe('12,500');
  });

  it('groups fr-CA values with a no-break space', () => {
    expect(formatPointsValue(1250, { locale: 'fr-CA' })).toBe(`1${NBSP}250`);
  });

  it.each([1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects %p', (points) => {
    expect(() => formatPoints(points)).toThrow(RangeError);
  });
});

describe('formatPrice', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [1499, '$14.99'],
    [1500, '$15.00'],
    [123456, '$1,234.56'],
    [-1499, '-$14.99'],
  ])('formats %p cents as %p', (cents, expected) => {
    expect(formatPrice(cents)).toBe(expected);
  });

  it('uses the bare $ symbol, not CA$', () => {
    expect(formatPrice(1499)).not.toContain('CA');
  });

  // PLAT-09 AC2: CAD for en-CA ($14.99) and fr-CA (14,99 $).
  it('renders CAD for en-CA as $14.99', () => {
    expect(formatPrice(1499, { locale: 'en-CA' })).toBe('$14.99');
  });

  it('renders CAD for fr-CA as 14,99 $ with a no-break space', () => {
    expect(formatPrice(1499, { locale: 'fr-CA' })).toBe(`14,99${NBSP}$`);
    expect(formatPrice(123456, { locale: 'fr-CA' })).toBe(`1${NBSP}234,56${NBSP}$`);
    expect(formatPrice(-1499, { locale: 'fr-CA' })).toBe(`-14,99${NBSP}$`);
  });

  it('formats the pseudo-locale like en-CA', () => {
    expect(formatPrice(1499, { locale: 'en-XA' })).toBe('$14.99');
  });

  it.each([14.99, NaN, -Infinity])('rejects non-integer cents %p', (cents) => {
    expect(() => formatPrice(cents)).toThrow(RangeError);
  });
});

describe('formatDate', () => {
  it('defaults to the medium style in the store time zone', () => {
    expect(formatDate(PICKUP)).toBe('Thu, Jan 15');
  });

  it.each([
    ['short', 'en-CA', 'Jan 15'],
    ['long', 'en-CA', 'Thursday, January 15, 2026'],
    ['medium', 'fr-CA', 'jeu. 15 janv.'],
    ['long', 'fr-CA', 'jeudi 15 janvier 2026'],
  ] as const)('formats the %s style for %s', (style, locale, expected) => {
    expect(formatDate(PICKUP, { style, locale })).toBe(expected);
  });

  it('uses the store day, not the device day, near midnight', () => {
    // 05:30 UTC on Jan 16 is still Jan 15 in Edmonton.
    expect(formatDate('2026-01-16T05:30:00Z', { style: 'short' })).toBe('Jan 15');
    expect(formatDate('2026-01-16T05:30:00Z', { style: 'short', timeZone: 'UTC' })).toBe('Jan 16');
  });

  it('accepts ISO strings and epoch milliseconds', () => {
    expect(formatDate(PICKUP.toISOString())).toBe('Thu, Jan 15');
    expect(formatDate(PICKUP.getTime())).toBe('Thu, Jan 15');
  });

  it('rejects invalid dates and time zones', () => {
    expect(() => formatDate('not a date')).toThrow(RangeError);
    expect(() => formatDate(PICKUP, { timeZone: 'Mars/Olympus' })).toThrow(RangeError);
  });
});

describe('formatPickupTime', () => {
  it('shows 12-hour time in Edmonton by default (Node ICU punctuation)', () => {
    expect(formatPickupTime(PICKUP)).toBe('11:30 a.m.');
  });

  it('follows the time zone passed for the location', () => {
    expect(formatPickupTime(PICKUP, { timeZone: 'America/Toronto' })).toBe('1:30 p.m.');
  });

  it('shows 24-hour time for fr-CA', () => {
    expect(formatPickupTime(PICKUP, { locale: 'fr-CA' })).toBe('11 h 30');
  });

  it('rejects invalid dates', () => {
    expect(() => formatPickupTime(Number.NaN)).toThrow(RangeError);
  });
});

describe('active app locale', () => {
  afterEach(async () => {
    await setAppLocale('en-CA');
  });

  it('is used when no locale is passed', async () => {
    await setAppLocale('en-XA');
    expect(formatPrice(1499)).toBe('$14.99');
    expect(formatPoints(1250)).toMatch(/^\[1,250 .+~+\]$/);
  });
});

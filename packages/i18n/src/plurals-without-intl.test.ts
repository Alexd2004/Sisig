/**
 * Hermes on RN 0.74 has no Intl.PluralRules (verified with the bundled hermes binary,
 * see README). i18next then falls back to a rule where only 1 is 'one'. This test
 * runs the formatters with PluralRules removed to guard that fallback.
 */
describe('points plurals without Intl.PluralRules (Hermes)', () => {
  const original = Intl.PluralRules;

  beforeAll(() => {
    // Simulate Hermes, which does not define it.
    Reflect.deleteProperty(Intl, 'PluralRules');
  });

  afterAll(() => {
    Object.defineProperty(Intl, 'PluralRules', {
      value: original,
      writable: true,
      configurable: true,
    });
  });

  it('still picks the right English unit', () => {
    jest.isolateModules(() => {
      expect(typeof Intl.PluralRules).toBe('undefined');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { formatPoints, formatPointsSpoken } = require('./format') as typeof import('./format');
      expect(formatPoints(0)).toBe('0 pts');
      expect(formatPoints(1)).toBe('1 pt');
      expect(formatPoints(2)).toBe('2 pts');
      expect(formatPoints(-1)).toBe('-1 pt');
      expect(formatPointsSpoken(1)).toBe('1 point');
      expect(formatPointsSpoken(1250)).toBe('1,250 points');
    });
  });
});

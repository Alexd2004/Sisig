import { formatPoints } from './format';
import { i18n, setAppLocale } from './instance';
import { resources } from './locales';
import { PSEUDO_EXPANSION, pseudoLocalize, pseudoLocalizeResources } from './pseudo';

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value]] : leaves(value, `${prefix}${key}.`)
  );
}

const PLACEHOLDER = /\{\{[^}]*\}\}/g;

describe('pseudoLocalize', () => {
  it('accents letters, brackets and expands the string', () => {
    expect(pseudoLocalize('Sign in')).toBe('[Šîĝñ îñ~~~]');
  });

  it('keeps interpolation placeholders intact', () => {
    expect(pseudoLocalize('Was {{price}}')).toBe('[Ŵáš {{price}}~~]');
  });

  it('pads even an empty string', () => {
    expect(pseudoLocalize('')).toBe('[~]');
  });
});

// PLAT-09 AC3: a pseudo-locale run shows expanded strings to reveal truncation.
describe('pseudo-locale resources', () => {
  const base = resources['en-CA'];

  it.each(Object.keys(base) as (keyof typeof base)[])(
    'expands every %s string and keeps its placeholders',
    (ns) => {
      const english = leaves(base[ns] as Tree);
      const pseudo = new Map(leaves(pseudoLocalizeResources(base[ns]) as Tree));

      expect([...pseudo.keys()]).toEqual(english.map(([key]) => key));
      for (const [key, source] of english) {
        const text = pseudo.get(key) as string;
        expect(text.startsWith('[') && text.endsWith(']')).toBe(true);
        // Placeholders are filled at runtime, so measure the translatable text only.
        const visible = (value: string): number => value.replace(PLACEHOLDER, '').length;
        expect(visible(text)).toBeGreaterThanOrEqual(visible(source) * (1 + PSEUDO_EXPANSION));
        expect(text.match(PLACEHOLDER)).toEqual(source.match(PLACEHOLDER));
        // No unaccented ASCII letters outside placeholders: hard-coded English stands out.
        expect(text.replace(PLACEHOLDER, '')).not.toMatch(/[A-Za-z]/);
      }
    }
  );

  describe('when the app runs in en-XA', () => {
    beforeAll(async () => {
      await setAppLocale('en-XA');
    });
    afterAll(async () => {
      await setAppLocale('en-CA');
    });

    it('translates through the generated bundles', () => {
      expect(i18n.language).toBe('en-XA');
      expect(i18n.t('shell:forcedUpdate.button')).toBe('[Ûþðáţé ñöŵ~~~~]');
      expect(i18n.t('ui:price.was', { price: '$14.99' })).toBe('[Ŵáš $14.99~~]');
    });

    it('keeps plurals and number formatting working', () => {
      expect(formatPoints(1)).toBe('[1 þţ~~]');
      expect(formatPoints(1250)).toBe('[1,250 þţš~~]');
    });
  });
});

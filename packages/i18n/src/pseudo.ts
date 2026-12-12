/**
 * Pseudo-localisation (PLAT-09). Turns 'Sign in' into '[Šîĝñ îñ~~~]': accented so
 * hard-coded English stands out, about 40% longer to expose truncation, and
 * bracketed so a clipped end is visible. Placeholders such as {{value}} and
 * nesting such as $t(key) are kept as they are so interpolation still works.
 */

const ACCENTED: Record<string, string> = {
  a: 'á',
  b: 'ƀ',
  c: 'ç',
  d: 'ð',
  e: 'é',
  f: 'ƒ',
  g: 'ĝ',
  h: 'ĥ',
  i: 'î',
  j: 'ĵ',
  k: 'ķ',
  l: 'ļ',
  m: 'ɱ',
  n: 'ñ',
  o: 'ö',
  p: 'þ',
  q: 'ǫ',
  r: 'ŕ',
  s: 'š',
  t: 'ţ',
  u: 'û',
  v: 'ṽ',
  w: 'ŵ',
  x: 'ẋ',
  y: 'ý',
  z: 'ž',
  A: 'Á',
  B: 'Ɓ',
  C: 'Ç',
  D: 'Ð',
  E: 'É',
  F: 'Ƒ',
  G: 'Ĝ',
  H: 'Ĥ',
  I: 'Î',
  J: 'Ĵ',
  K: 'Ķ',
  L: 'Ļ',
  M: 'Ṁ',
  N: 'Ñ',
  O: 'Ö',
  P: 'Þ',
  Q: 'Ǫ',
  R: 'Ŕ',
  S: 'Š',
  T: 'Ţ',
  U: 'Û',
  V: 'Ṽ',
  W: 'Ŵ',
  X: 'Ẋ',
  Y: 'Ý',
  Z: 'Ž',
};

/** Tokens left untouched: {{interpolation}}, $t(nesting) and <tags>. */
const TOKEN = /(\{\{[^}]*\}\}|\$t\([^)]*\)|<[^>]*>)/g;

/** Expansion added to every string. German and French run 30-40% longer than English. */
export const PSEUDO_EXPANSION = 0.4;

export function pseudoLocalize(text: string): string {
  let visibleLength = 0;
  const body = text
    .split(TOKEN)
    .map((part, index) => {
      // split() with a capture group puts the tokens at odd indexes.
      if (index % 2 === 1) {
        return part;
      }
      visibleLength += part.length;
      return part.replace(/[A-Za-z]/g, (ch) => ACCENTED[ch] ?? ch);
    })
    .join('');
  const padding = '~'.repeat(Math.max(1, Math.ceil(visibleLength * PSEUDO_EXPANSION)));
  return `[${body}${padding}]`;
}

/** A resource tree with the same keys as `tree` and every string pseudo-localised. */
export function pseudoLocalizeResources<T>(tree: T): T {
  if (typeof tree === 'string') {
    return pseudoLocalize(tree) as T;
  }
  if (tree !== null && typeof tree === 'object') {
    return Object.fromEntries(
      Object.entries(tree).map(([key, value]) => [key, pseudoLocalizeResources(value)])
    ) as T;
  }
  return tree;
}

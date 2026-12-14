/**
 * DATA-05 AC1 drift test: the offer rules have one behaviour in two runtimes.
 *
 * - The shared case table in supabase/tests/database/18_offer_config.sql lists JSON values
 *   with the exact error keys expected. pgTAP asserts the SQL validators return them; this
 *   test asserts the zod mirror in ./offers.ts returns the same keys for every row.
 * - Every key the TS mirror can return appears in at least one case, so a rule cannot be
 *   added on one side without a case that pins it on both.
 * - Every row-rule key is the name of a CHECK constraint in the migration that creates
 *   public.offers, so a form error and a database error for the same rule carry one key.
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  OFFER_AUDIENCE_PARAMS_ERROR_KEYS,
  OFFER_AUDIENCES,
  OFFER_CONFIG_ERROR_KEYS,
  OFFER_ROW_DB_ONLY_ERROR_KEYS,
  OFFER_ROW_ERROR_KEYS,
  OFFER_TYPES,
  offerAudienceParamsErrors,
  offerConfigErrors,
  type OfferAudience,
  type OfferType,
} from './offers';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CASES_FILE = path.join(REPO_ROOT, 'supabase/tests/database/18_offer_config.sql');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase/migrations');

interface RuleCase {
  kind: 'config' | 'audience';
  subject: string;
  value: string;
  expected: string[];
}

/** The rows between the BEGIN and END markers, one per line. */
function parseCases(sql: string): RuleCase[] {
  const start = sql.indexOf('-- BEGIN offer rule cases');
  const end = sql.indexOf('-- END offer rule cases');
  if (start < 0 || end < start) {
    throw new Error('offer rule case markers not found');
  }
  const cases: RuleCase[] = [];
  for (const line of sql.slice(start, end).split('\n')) {
    if (!line.trim().startsWith('(')) {
      continue;
    }
    const match = line.match(
      /^\s*\('(config|audience)', '([a-z_]+)', '([^']*)', '\{([^}]*)\}'\)[,;]\s*$/
    );
    if (!match) {
      throw new Error(`Unparseable case row: ${line}`);
    }
    cases.push({
      kind: match[1] as RuleCase['kind'],
      subject: match[2],
      value: match[3],
      expected: match[4] === '' ? [] : match[4].split(','),
    });
  }
  return cases;
}

const cases = parseCases(fs.readFileSync(CASES_FILE, 'utf8'));

function tsKeys(c: RuleCase): string[] {
  const value: unknown = JSON.parse(c.value);
  return c.kind === 'config'
    ? offerConfigErrors(c.subject as OfferType, value)
    : offerAudienceParamsErrors(c.subject as OfferAudience, value);
}

describe('offer rules drift (zod mirror <-> SQL validators)', () => {
  it('reads the shared cases', () => {
    expect(cases.length).toBeGreaterThan(40);
    expect(new Set(cases.filter((c) => c.kind === 'config').map((c) => c.subject))).toEqual(
      new Set(OFFER_TYPES)
    );
    expect(new Set(cases.filter((c) => c.kind === 'audience').map((c) => c.subject))).toEqual(
      new Set(OFFER_AUDIENCES)
    );
  });

  it.each(cases.map((c) => [`${c.kind} ${c.subject} ${c.value}`, c] as const))(
    '%s gives the same keys as SQL',
    (_name, c) => {
      expect(tsKeys(c)).toEqual(c.expected);
    }
  );

  it('every key the mirror can return is pinned by a case', () => {
    const covered = new Set(cases.flatMap((c) => c.expected));
    const keys: string[] = [...OFFER_CONFIG_ERROR_KEYS, ...OFFER_AUDIENCE_PARAMS_ERROR_KEYS];
    expect(keys.filter((key) => !covered.has(key))).toEqual([]);
  });

  it('every row-rule key is a CHECK constraint (or raised error) of public.offers', () => {
    const file = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith('_create_offers.sql'))
      .sort()
      .pop();
    expect(file).toBeDefined();
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file as string), 'utf8');
    const constraints = new Set(
      [...sql.matchAll(/constraint (offers_[a-z_]+) check/g)].map((m) => m[1])
    );
    for (const key of OFFER_ROW_ERROR_KEYS) {
      expect(constraints).toContain(key);
    }
    expect(constraints).toContain('offers_total_cap_not_below_claimed');
    for (const key of OFFER_ROW_DB_ONLY_ERROR_KEYS) {
      expect(sql).toContain(key);
    }
  });
});

describe('case parser self-check', () => {
  it('reads rows between the markers only', () => {
    const sample = [
      "('config', 'ignored', '{}', '{}'),",
      '-- BEGIN offer rule cases',
      'insert into x values',
      `  ('config', 'percent_off', '{"percent":0}', '{offer_config.percent.out_of_range}'),`,
      "  ('audience', 'all', '{}', '{}');",
      '-- END offer rule cases',
    ].join('\n');
    expect(parseCases(sample)).toEqual([
      {
        kind: 'config',
        subject: 'percent_off',
        value: '{"percent":0}',
        expected: ['offer_config.percent.out_of_range'],
      },
      { kind: 'audience', subject: 'all', value: '{}', expected: [] },
    ]);
  });

  it('rejects a malformed row', () => {
    expect(() =>
      parseCases('-- BEGIN offer rule cases\n  (config, x)\n-- END offer rule cases')
    ).toThrow(/Unparseable/);
  });
});

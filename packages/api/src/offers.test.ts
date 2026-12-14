import {
  OFFER_AUDIENCES,
  OFFER_CLAIM_STATUSES,
  OFFER_TYPES,
  REDEMPTION_CHANNELS,
  offerAudienceParamsSchema,
  offerConfigErrors,
  offerConfigSchema,
  offerErrorKeysFromDbError,
  offerInputSchema,
  type OfferInput,
} from './offers';

const ITEM = '3e000000-0000-4000-8000-000000000201';

function messages(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? [] : (result.error?.issues ?? []).map((issue) => issue.message).sort();
}

function issuesByPath(input: unknown): Record<string, string[]> {
  const result = offerInputSchema.safeParse(input);
  const byPath: Record<string, string[]> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path.join('.');
      (byPath[key] ??= []).push(issue.message);
    }
  }
  return byPath;
}

const validOffer: OfferInput = {
  title: 'Ten percent off',
  offer_type: 'percent_off',
  config: { percent: 10 },
};

describe('offer enums', () => {
  it('match the database enums', () => {
    expect(OFFER_TYPES).toEqual(['percent_off', 'amount_off', 'free_item', 'bogo', 'bonus_points']);
    expect(OFFER_AUDIENCES).toEqual(['all', 'new_members', 'birthday_month', 'inactive']);
    expect(OFFER_CLAIM_STATUSES).toEqual(['claimed', 'redeemed', 'expired', 'void']);
    expect(REDEMPTION_CHANNELS).toEqual(['counter', 'pickup']);
  });
});

describe('offerConfigSchema (AC1 examples)', () => {
  it.each([
    ['percent_off', { percent: 0 }, ['offer_config.percent.out_of_range']],
    ['percent_off', { percent: 150 }, ['offer_config.percent.out_of_range']],
    ['free_item', {}, ['offer_config.menu_item_id.required']],
    ['bonus_points', { multiplier: 10 }, ['offer_config.multiplier.out_of_range']],
  ] as const)('%s %j is rejected with %j', (type, config, keys) => {
    expect(messages(offerConfigSchema(type).safeParse(config))).toEqual(keys);
  });

  it.each([
    ['percent_off', { percent: 25, max_discount_cents: 500 }],
    ['amount_off', { amount_cents: 300 }],
    ['free_item', { menu_item_id: ITEM }],
    ['bogo', { buy_category_id: ITEM, get_menu_item_id: ITEM }],
    ['bonus_points', { multiplier: 2.5 }],
    ['bonus_points', { flat_points: 100 }],
  ] as const)('%s %j is accepted and returned as is', (type, config) => {
    const result = offerConfigSchema(type).safeParse(config);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(config);
  });

  it('reports every error at once, sorted', () => {
    expect(offerConfigErrors('bogo', { qty: 2, buy_menu_item_id: 'x' })).toEqual([
      'offer_config.bogo.get_target_required',
      'offer_config.buy_menu_item_id.invalid_type',
      'offer_config.unknown_key',
    ]);
  });

  it('treats null and undefined as absent', () => {
    expect(offerConfigErrors('percent_off', { percent: 10, max_discount_cents: null })).toEqual([]);
    expect(
      offerConfigErrors('percent_off', { percent: 10, max_discount_cents: undefined })
    ).toEqual([]);
    expect(offerConfigErrors('amount_off', { amount_cents: null })).toEqual([
      'offer_config.amount_cents.required',
    ]);
  });

  it('rejects non-finite numbers as the wrong type', () => {
    expect(offerConfigErrors('bonus_points', { multiplier: Number.NaN })).toEqual([
      'offer_config.multiplier.invalid_type',
    ]);
    expect(offerConfigErrors('amount_off', { amount_cents: Number.POSITIVE_INFINITY })).toEqual([
      'offer_config.amount_cents.invalid_type',
    ]);
  });
});

describe('offerAudienceParamsSchema', () => {
  it('requires days for new_members and inactive', () => {
    expect(messages(offerAudienceParamsSchema('new_members').safeParse({}))).toEqual([
      'offer_audience_params.days.required',
    ]);
    expect(messages(offerAudienceParamsSchema('inactive').safeParse({ days: 731 }))).toEqual([
      'offer_audience_params.days.out_of_range',
    ]);
    expect(offerAudienceParamsSchema('inactive').safeParse({ days: 60 }).success).toBe(true);
  });

  it('takes no params for all and birthday_month', () => {
    expect(messages(offerAudienceParamsSchema('birthday_month').safeParse({ days: 1 }))).toEqual([
      'offer_audience_params.unknown_key',
    ]);
  });
});

describe('offerInputSchema', () => {
  it('accepts a minimal offer and leaves defaults to the database', () => {
    const result = offerInputSchema.safeParse(validOffer);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(validOffer);
  });

  it('rejects ends_at earlier than or equal to starts_at with the constraint name (AC2)', () => {
    expect(
      issuesByPath({
        ...validOffer,
        starts_at: '2027-01-02T00:00:00Z',
        ends_at: '2027-01-01T00:00:00-07:00',
      })
    ).toEqual({ ends_at: ['offers_window_order'] });
    expect(
      issuesByPath({
        ...validOffer,
        starts_at: '2027-01-01T07:00:00Z',
        ends_at: '2027-01-01T00:00:00-07:00',
      })
    ).toEqual({ ends_at: ['offers_window_order'] });
    expect(
      issuesByPath({ ...validOffer, starts_at: '2027-01-01T00:00:00Z', ends_at: null })
    ).toEqual({});
  });

  it('rejects per_user_limit below 1 with the constraint name (AC2)', () => {
    expect(issuesByPath({ ...validOffer, per_user_limit: 0 })).toEqual({
      per_user_limit: ['offers_per_user_limit_positive'],
    });
    expect(issuesByPath({ ...validOffer, per_user_limit: -1 })).toEqual({
      per_user_limit: ['offers_per_user_limit_positive'],
    });
  });

  it('uses the constraint names for the other row rules', () => {
    expect(
      issuesByPath({
        ...validOffer,
        title: '  ',
        total_cap: 0,
        min_spend_cents: -1,
        claim_validity_days: 366,
        redeemable_channels: [],
      })
    ).toEqual({
      title: ['offers_title_not_blank'],
      total_cap: ['offers_total_cap_positive'],
      min_spend_cents: ['offers_min_spend_cents_non_negative'],
      claim_validity_days: ['offers_claim_validity_days_range'],
      redeemable_channels: ['offers_redeemable_channels_not_empty'],
    });
  });

  it('puts config and audience_params keys on their fields', () => {
    expect(
      issuesByPath({
        ...validOffer,
        config: { percent: 150 },
        audience: 'new_members',
      })
    ).toEqual({
      config: ['offer_config.percent.out_of_range'],
      audience_params: ['offer_audience_params.days.required'],
    });
  });

  it('applies the database default {} to an omitted config, as the database does', () => {
    expect(issuesByPath({ title: 'No config', offer_type: 'amount_off' })).toEqual({
      config: ['offer_config.amount_cents.required'],
    });
  });

  it('refuses columns clients cannot write', () => {
    const result = offerInputSchema.safeParse({ ...validOffer, claimed_count: 3 });
    expect(result.success).toBe(false);
  });
});

describe('offerErrorKeysFromDbError', () => {
  it('reads config and audience keys from DETAIL', () => {
    expect(
      offerErrorKeysFromDbError({
        code: '23514',
        message:
          'offers_config_invalid: offer_config.percent.out_of_range, offer_config.unknown_key',
        details: 'offer_config.percent.out_of_range,offer_config.unknown_key',
      })
    ).toEqual(['offer_config.percent.out_of_range', 'offer_config.unknown_key']);
    expect(
      offerErrorKeysFromDbError({
        code: '23514',
        message: 'offers_config_invalid: offer_config.menu_item_id.not_found',
        details: 'offer_config.menu_item_id.not_found',
      })
    ).toEqual(['offer_config.menu_item_id.not_found']);
  });

  it('reads a CHECK constraint name', () => {
    expect(
      offerErrorKeysFromDbError({
        code: '23514',
        message: 'new row for relation "offers" violates check constraint "offers_window_order"',
      })
    ).toEqual(['offers_window_order']);
  });

  it('recognises the material-field lock (AC3)', () => {
    expect(
      offerErrorKeysFromDbError({
        code: '55000',
        message:
          'offers_material_locked: this offer has claims, so offer_type and config cannot change.',
      })
    ).toEqual(['offers_material_locked']);
  });

  it('returns nothing for unrelated errors', () => {
    expect(offerErrorKeysFromDbError({ code: '42501', message: 'permission denied' })).toEqual([]);
    expect(
      offerErrorKeysFromDbError({
        code: '23514',
        message:
          'new row for relation "menu_items" violates check constraint "menu_items_price_cents_non_negative"',
      })
    ).toEqual([]);
  });
});

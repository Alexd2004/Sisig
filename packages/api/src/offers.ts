import { z } from 'zod';
import { Constants, type Tables } from './database.types';

/**
 * Offers (DATA-05): enums, row types and the shared validation rules.
 *
 * The rules mirror the SQL in supabase/migrations/*_create_offer_validators.sql and
 * *_create_offers.sql, and report the SAME error keys, so an admin form (CMS-03) and the
 * database reject the same values with the same keys:
 *
 * - config: `offer_config.<field>.required | invalid_type | out_of_range`, plus
 *   `offer_config.not_object`, `offer_config.unknown_key` and the exactly-one-of keys.
 * - audience_params: the same pattern under `offer_audience_params`.
 * - row rules: the name of the CHECK constraint (for example `offers_window_order`).
 *
 * The case table in supabase/tests/database/18_offer_config.sql pins both sides: pgTAP runs
 * it against SQL and offer-rules-drift.test.ts against this file, and the Jest test fails
 * if a key here has no case. To change a rule, change both (a new migration with
 * `create or replace` on the SQL function) and add a case row.
 *
 * Known gap: JSON numbers beyond double precision (for example 1e400, or 100.00000000000000001)
 * are exact in SQL but rounded by JSON.parse, so the two sides can disagree on them. Values a
 * form produces are JS numbers and serialize exactly, so the form-to-database path agrees.
 */

export const OFFER_TYPES = Constants.public.Enums.offer_type;
export const OFFER_AUDIENCES = Constants.public.Enums.offer_audience;
export const OFFER_CLAIM_STATUSES = Constants.public.Enums.offer_claim_status;
export const REDEMPTION_CHANNELS = Constants.public.Enums.redemption_channel;

export type OfferType = (typeof OFFER_TYPES)[number];
export type OfferAudience = (typeof OFFER_AUDIENCES)[number];
export type OfferClaimStatus = (typeof OFFER_CLAIM_STATUSES)[number];
export type RedemptionChannel = (typeof REDEMPTION_CHANNELS)[number];

/** A row of public.offers. `config` and `audience_params` are JSON; see the config types. */
export type Offer = Tables<'offers'>;
/** A row of public.offer_claims, as public.claim_offer returns it. */
export type OfferClaim = Tables<'offer_claims'>;

export interface PercentOffConfig {
  /** 1-100. */
  percent: number;
  /** Cap on the discount in cents, 1-1,000,000. */
  max_discount_cents?: number;
}
export interface AmountOffConfig {
  /** 1-1,000,000 cents. */
  amount_cents: number;
}
export interface FreeItemConfig {
  menu_item_id: string;
}
/** Buy one, get one: exactly one buy target and exactly one get target. */
export type BogoConfig = (
  | { buy_menu_item_id: string; buy_category_id?: undefined }
  | { buy_category_id: string; buy_menu_item_id?: undefined }
) &
  (
    | { get_menu_item_id: string; get_category_id?: undefined }
    | { get_category_id: string; get_menu_item_id?: undefined }
  );
/** Exactly one of a flat bonus (1-100,000 points) or a multiplier (> 1 and <= 5). */
export type BonusPointsConfig =
  { flat_points: number; multiplier?: undefined } | { multiplier: number; flat_points?: undefined };

export interface OfferConfigByType {
  percent_off: PercentOffConfig;
  amount_off: AmountOffConfig;
  free_item: FreeItemConfig;
  bogo: BogoConfig;
  bonus_points: BonusPointsConfig;
}

/** Every key offerConfigErrors (and private.offer_config_errors) can return. */
export const OFFER_CONFIG_ERROR_KEYS = [
  'offer_config.not_object',
  'offer_config.unknown_key',
  'offer_config.percent.required',
  'offer_config.percent.invalid_type',
  'offer_config.percent.out_of_range',
  'offer_config.max_discount_cents.invalid_type',
  'offer_config.max_discount_cents.out_of_range',
  'offer_config.amount_cents.required',
  'offer_config.amount_cents.invalid_type',
  'offer_config.amount_cents.out_of_range',
  'offer_config.menu_item_id.required',
  'offer_config.menu_item_id.invalid_type',
  'offer_config.buy_menu_item_id.invalid_type',
  'offer_config.buy_category_id.invalid_type',
  'offer_config.get_menu_item_id.invalid_type',
  'offer_config.get_category_id.invalid_type',
  'offer_config.bogo.buy_target_required',
  'offer_config.bogo.get_target_required',
  'offer_config.flat_points.invalid_type',
  'offer_config.flat_points.out_of_range',
  'offer_config.multiplier.invalid_type',
  'offer_config.multiplier.out_of_range',
  'offer_config.bonus_points.mode_required',
] as const;

/**
 * Keys only the database reports, because it alone knows the menu: the referenced item or
 * category does not exist or is archived.
 */
export const OFFER_CONFIG_DB_ONLY_ERROR_KEYS = [
  'offer_config.menu_item_id.not_found',
  'offer_config.buy_menu_item_id.not_found',
  'offer_config.buy_category_id.not_found',
  'offer_config.get_menu_item_id.not_found',
  'offer_config.get_category_id.not_found',
] as const;

/** Every key offerAudienceParamsErrors (and private.offer_audience_params_errors) can return. */
export const OFFER_AUDIENCE_PARAMS_ERROR_KEYS = [
  'offer_audience_params.not_object',
  'offer_audience_params.unknown_key',
  'offer_audience_params.days.required',
  'offer_audience_params.days.invalid_type',
  'offer_audience_params.days.out_of_range',
] as const;

/** Row rules offerInputSchema checks. Each is the name of a CHECK constraint on public.offers. */
export const OFFER_ROW_ERROR_KEYS = [
  'offers_title_not_blank',
  'offers_window_order',
  'offers_per_user_limit_positive',
  'offers_total_cap_positive',
  'offers_min_spend_cents_non_negative',
  'offers_claim_validity_days_range',
  'offers_redeemable_channels_not_empty',
] as const;

/**
 * Row errors only the database reports: the cap is below the claims already made, and the
 * material-field lock (offer_type or config changed after the offer was claimed; duplicate
 * the offer instead).
 */
export const OFFER_ROW_DB_ONLY_ERROR_KEYS = [
  'offers_total_cap_not_below_claimed',
  'offers_material_locked',
] as const;

export type OfferConfigErrorKey =
  (typeof OFFER_CONFIG_ERROR_KEYS)[number] | (typeof OFFER_CONFIG_DB_ONLY_ERROR_KEYS)[number];
export type OfferAudienceParamsErrorKey = (typeof OFFER_AUDIENCE_PARAMS_ERROR_KEYS)[number];
export type OfferRowErrorKey =
  (typeof OFFER_ROW_ERROR_KEYS)[number] | (typeof OFFER_ROW_DB_ONLY_ERROR_KEYS)[number];
export type OfferErrorKey = OfferConfigErrorKey | OfferAudienceParamsErrorKey | OfferRowErrorKey;

// Field helpers: the same steps as the private.offer_json_* SQL helpers --------------

type JsonObject = Record<string, unknown>;
type Prefix = 'offer_config' | 'offer_audience_params';

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Present with a non-null value (JSON null and undefined count as absent). */
function has(value: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key) && value[key] != null;
}

function unknownKeyErrors(value: JsonObject, allowed: readonly string[], prefix: Prefix): string[] {
  return Object.keys(value).some((key) => value[key] !== undefined && !allowed.includes(key))
    ? [`${prefix}.unknown_key`]
    : [];
}

function intErrors(
  value: JsonObject,
  key: string,
  min: number,
  max: number,
  required: boolean,
  prefix: Prefix
): string[] {
  if (!has(value, key)) {
    return required ? [`${prefix}.${key}.required`] : [];
  }
  const field = value[key];
  if (typeof field !== 'number' || !Number.isInteger(field)) {
    return [`${prefix}.${key}.invalid_type`];
  }
  return field < min || field > max ? [`${prefix}.${key}.out_of_range`] : [];
}

function uuidErrors(value: JsonObject, key: string, required: boolean, prefix: Prefix): string[] {
  if (!has(value, key)) {
    return required ? [`${prefix}.${key}.required`] : [];
  }
  const field = value[key];
  return typeof field === 'string' && UUID_PATTERN.test(field)
    ? []
    : [`${prefix}.${key}.invalid_type`];
}

function sortedKeys<K extends string>(keys: string[]): K[] {
  return [...new Set(keys)].sort() as K[];
}

const CONFIG_RULES: Record<OfferType, (config: JsonObject) => string[]> = {
  percent_off: (c) => [
    ...unknownKeyErrors(c, ['percent', 'max_discount_cents'], 'offer_config'),
    ...intErrors(c, 'percent', 1, 100, true, 'offer_config'),
    ...intErrors(c, 'max_discount_cents', 1, 1_000_000, false, 'offer_config'),
  ],
  amount_off: (c) => [
    ...unknownKeyErrors(c, ['amount_cents'], 'offer_config'),
    ...intErrors(c, 'amount_cents', 1, 1_000_000, true, 'offer_config'),
  ],
  free_item: (c) => [
    ...unknownKeyErrors(c, ['menu_item_id'], 'offer_config'),
    ...uuidErrors(c, 'menu_item_id', true, 'offer_config'),
  ],
  bogo: (c) => [
    ...unknownKeyErrors(
      c,
      ['buy_menu_item_id', 'buy_category_id', 'get_menu_item_id', 'get_category_id'],
      'offer_config'
    ),
    ...uuidErrors(c, 'buy_menu_item_id', false, 'offer_config'),
    ...uuidErrors(c, 'buy_category_id', false, 'offer_config'),
    ...uuidErrors(c, 'get_menu_item_id', false, 'offer_config'),
    ...uuidErrors(c, 'get_category_id', false, 'offer_config'),
    ...(has(c, 'buy_menu_item_id') === has(c, 'buy_category_id')
      ? ['offer_config.bogo.buy_target_required']
      : []),
    ...(has(c, 'get_menu_item_id') === has(c, 'get_category_id')
      ? ['offer_config.bogo.get_target_required']
      : []),
  ],
  bonus_points: (c) => {
    const errors = [
      ...unknownKeyErrors(c, ['flat_points', 'multiplier'], 'offer_config'),
      ...intErrors(c, 'flat_points', 1, 100_000, false, 'offer_config'),
    ];
    if (has(c, 'multiplier')) {
      const multiplier = c.multiplier;
      if (typeof multiplier !== 'number' || !Number.isFinite(multiplier)) {
        errors.push('offer_config.multiplier.invalid_type');
      } else if (multiplier <= 1 || multiplier > 5) {
        errors.push('offer_config.multiplier.out_of_range');
      }
    }
    if (has(c, 'flat_points') === has(c, 'multiplier')) {
      errors.push('offer_config.bonus_points.mode_required');
    }
    return errors;
  },
};

/**
 * The error keys for an offer config, sorted (empty when valid). Same result as
 * private.offer_config_errors(offer_type, config) for the same JSON value.
 */
export function offerConfigErrors(type: OfferType, config: unknown): OfferConfigErrorKey[] {
  if (!isObject(config)) {
    return ['offer_config.not_object'];
  }
  return sortedKeys(CONFIG_RULES[type](config));
}

/**
 * The error keys for an offer's audience_params, sorted (empty when valid). Same result as
 * private.offer_audience_params_errors(audience, params).
 */
export function offerAudienceParamsErrors(
  audience: OfferAudience,
  params: unknown
): OfferAudienceParamsErrorKey[] {
  if (!isObject(params)) {
    return ['offer_audience_params.not_object'];
  }
  switch (audience) {
    case 'all':
    case 'birthday_month':
      return sortedKeys(unknownKeyErrors(params, [], 'offer_audience_params'));
    case 'new_members':
      return sortedKeys([
        ...unknownKeyErrors(params, ['days'], 'offer_audience_params'),
        ...intErrors(params, 'days', 1, 365, true, 'offer_audience_params'),
      ]);
    case 'inactive':
      return sortedKeys([
        ...unknownKeyErrors(params, ['days'], 'offer_audience_params'),
        ...intErrors(params, 'days', 1, 730, true, 'offer_audience_params'),
      ]);
  }
}

// Zod schemas ---------------------------------------------------------------------

/**
 * Zod schema for the config of one offer_type. Each issue's message is an error key; the
 * output is the typed config.
 */
export function offerConfigSchema<T extends OfferType>(type: T) {
  return z
    .unknown()
    .superRefine((value, ctx) => {
      for (const key of offerConfigErrors(type, value)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: key });
      }
    })
    .transform((value) => value as OfferConfigByType[T]);
}

/** Zod schema for the audience_params of one audience. Issue messages are error keys. */
export function offerAudienceParamsSchema(audience: OfferAudience) {
  return z
    .unknown()
    .superRefine((value, ctx) => {
      for (const key of offerAudienceParamsErrors(audience, value)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: key });
      }
    })
    .transform((value) => value as Record<string, number>);
}

const int = () => z.number().int();
const timestamp = z.string().datetime({ offset: true });

/**
 * The admin offer form (CMS-03): the columns an admin may insert or update on public.offers.
 * Omitted fields take the database defaults. Rule violations carry the same key the database
 * reports: the CHECK constraint name, or the config / audience_params keys (on the `config`
 * and `audience_params` paths).
 */
export const offerInputSchema = z
  .object({
    title: z.string().refine((value) => value.trim() !== '', 'offers_title_not_blank'),
    description: z.string().nullable().optional(),
    terms: z.string().nullable().optional(),
    image_path: z.string().nullable().optional(),
    offer_type: z.enum(OFFER_TYPES),
    config: z.unknown(),
    min_spend_cents: int().min(0, 'offers_min_spend_cents_non_negative').optional(),
    starts_at: timestamp.nullable().optional(),
    ends_at: timestamp.nullable().optional(),
    audience: z.enum(OFFER_AUDIENCES).optional(),
    audience_params: z.unknown().optional(),
    per_user_limit: int().min(1, 'offers_per_user_limit_positive').optional(),
    total_cap: int().min(1, 'offers_total_cap_positive').nullable().optional(),
    claim_validity_days: int()
      .min(1, 'offers_claim_validity_days_range')
      .max(365, 'offers_claim_validity_days_range')
      .nullable()
      .optional(),
    redeemable_channels: z
      .array(z.enum(REDEMPTION_CHANNELS))
      .min(1, 'offers_redeemable_channels_not_empty')
      .optional(),
    is_active: z.boolean().optional(),
    sort_order: int().optional(),
    archived_at: timestamp.nullable().optional(),
  })
  .strict()
  .superRefine((offer, ctx) => {
    // The database defaults: config {}, audience 'all', audience_params {}.
    const config = offer.config === undefined ? {} : offer.config;
    for (const key of offerConfigErrors(offer.offer_type, config)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['config'], message: key });
    }
    const audience = offer.audience ?? 'all';
    const params = offer.audience_params === undefined ? {} : offer.audience_params;
    for (const key of offerAudienceParamsErrors(audience, params)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['audience_params'], message: key });
    }
    if (
      offer.starts_at &&
      offer.ends_at &&
      Date.parse(offer.ends_at) <= Date.parse(offer.starts_at)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ends_at'],
        message: 'offers_window_order',
      });
    }
  });

export type OfferInput = z.input<typeof offerInputSchema>;

const ALL_ERROR_KEYS: ReadonlySet<string> = new Set<string>([
  ...OFFER_CONFIG_ERROR_KEYS,
  ...OFFER_CONFIG_DB_ONLY_ERROR_KEYS,
  ...OFFER_AUDIENCE_PARAMS_ERROR_KEYS,
  ...OFFER_ROW_ERROR_KEYS,
  ...OFFER_ROW_DB_ONLY_ERROR_KEYS,
]);

/**
 * The error keys in a PostgREST error from an offers insert or update, so CMS-03 can show
 * a server rejection with the same copy as a form error. Returns [] for any other error.
 */
export function offerErrorKeysFromDbError(err: {
  code?: string;
  message?: string;
  details?: string | null;
}): OfferErrorKey[] {
  const message = err.message ?? '';
  let keys: string[] = [];
  if (
    err.code === '23514' &&
    (message.startsWith('offers_config_invalid:') ||
      message.startsWith('offers_audience_params_invalid:'))
  ) {
    keys = (err.details ?? '').split(',');
  } else if (err.code === '55000' && message.startsWith('offers_material_locked')) {
    keys = ['offers_material_locked'];
  } else if (err.code === '23514') {
    const constraint = message.match(/violates check constraint "([a-z_]+)"/)?.[1];
    keys = constraint ? [constraint] : [];
  }
  return keys.filter((key): key is OfferErrorKey => ALL_ERROR_KEYS.has(key));
}

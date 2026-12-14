export { apiUrl, buildHeaders } from './utils';
export {
  createSupabaseClient,
  AppError,
  normalizeError,
  normalizeErrorAsync,
  isRetryableError,
} from './client';
export {
  DOMAIN_ERRORS,
  DOMAIN_ERROR_CODES,
  DomainError,
  isDomainError,
  isDomainErrorCode,
} from './domain-errors';
export type { DomainErrorCode, DomainErrorContext } from './domain-errors';
export type { StorageAdapter, SupabaseClientConfig } from './client';
export { createQueryClient, shouldRetryQuery } from './query-client';
export { keys, persistedQueryKeyPrefixes, shouldPersistQuery } from './query-keys';
export {
  useMenu,
  useMenuCategories,
  useProduct,
  menuCategoriesQueryOptions,
} from './hooks/useMenu';
export {
  POINTS_HISTORY_MAX_PAGE_SIZE,
  POINTS_HISTORY_PAGE_SIZE,
  POINTS_STALE_TIME,
  fetchPointsHistoryPage,
  fetchPointsSummary,
  invalidatePoints,
  pointsHistoryInfiniteQueryOptions,
  pointsHistoryPageInputSchema,
  pointsHistoryRowSchema,
  pointsSummaryQueryOptions,
  pointsSummarySchema,
  usePointsHistory,
  usePointsSummary,
} from './hooks/usePoints';
export type {
  PointsHistoryCursor,
  PointsHistoryPageInput,
  PointsHistoryRow,
  PointsSourceType,
  PointsSummary,
} from './hooks/usePoints';
export { subscribePointBalance } from './loyalty-realtime';
export { DEFAULT_APP_CONFIG, appConfigQueryOptions, parseAppConfig } from './remote-config';
export type {
  AppConfig,
  AppConfigKey,
  AppConfigRow,
  ConfigIssue,
  ConfigReporter,
} from './remote-config';
export {
  CMS_GC_TIME,
  CMS_LOCALES,
  CMS_STALE_TIME,
  LEGAL_DOC_TYPES,
  cmsCollectionQueryOptions,
  cmsDocumentQueryKey,
  cmsDocumentQueryOptions,
  parseFaqRows,
  parseLegalRow,
  parsePageRow,
} from './cms';
export type {
  CmsCollectionItems,
  CmsCollectionRef,
  CmsDocument,
  CmsDocumentRef,
  CmsFaqItem,
  CmsLocale,
  LegalDocType,
} from './cms';
export { useCreateOrder, useRedeemPoints, optimisticUpdate } from './mutations';
export type { OptimisticUpdateConfig } from './mutations';
export {
  OFFER_TYPES,
  OFFER_AUDIENCES,
  OFFER_CLAIM_STATUSES,
  REDEMPTION_CHANNELS,
  OFFER_CONFIG_ERROR_KEYS,
  OFFER_CONFIG_DB_ONLY_ERROR_KEYS,
  OFFER_AUDIENCE_PARAMS_ERROR_KEYS,
  OFFER_ROW_ERROR_KEYS,
  OFFER_ROW_DB_ONLY_ERROR_KEYS,
  offerConfigErrors,
  offerAudienceParamsErrors,
  offerConfigSchema,
  offerAudienceParamsSchema,
  offerInputSchema,
  offerErrorKeysFromDbError,
} from './offers';
export type {
  Offer,
  OfferClaim,
  OfferType,
  OfferAudience,
  OfferClaimStatus,
  RedemptionChannel,
  OfferInput,
  OfferConfigByType,
  PercentOffConfig,
  AmountOffConfig,
  FreeItemConfig,
  BogoConfig,
  BonusPointsConfig,
  OfferErrorKey,
  OfferConfigErrorKey,
  OfferAudienceParamsErrorKey,
  OfferRowErrorKey,
} from './offers';
export type { Database } from './database.types';
export {
  ALLOWED_IMAGE_MIME_TYPES,
  IMAGE_BUCKETS,
  IMAGE_CACHE_CONTROL,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  THUMBNAIL_DIMENSION,
  buildImagePath,
  imageUrls,
  thumbnailPathFor,
} from './images/image-paths';
export type {
  ImageBucket,
  ImageFolder,
  ImageLocation,
  ImageMimeType,
  ImageTarget,
  ImageUrls,
} from './images/image-paths';
export type {
  EncodeOptions,
  EncodedImage,
  HashBytes,
  ImageProcessor,
} from './images/image-processor';
export { createCanvasImageProcessor } from './images/canvas-image-processor';
export type { BlobLike, CanvasGlobals } from './images/canvas-image-processor';
export { normalizeStorageError, uploadImage } from './images/upload-image';
export type { UploadImageOptions, UploadedImage } from './images/upload-image';

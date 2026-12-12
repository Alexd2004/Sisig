/**
 * uploadImage(): the admin upload helper for the public image buckets (DATA-11).
 *
 * Used by the CMS (CMS-01 menu, CMS-04 content). It resizes the image to at most
 * 1200 px, encodes WebP when the platform can, names the object after the SHA-256 of the
 * encoded bytes, uploads a 400 px thumbnail next to it and returns the value to store in
 * the row plus the public URLs.
 *
 * Replacing an image: call uploadImage() with the new file and save the returned
 * `imagePath` on the row. Different bytes give a different name and URL, so a client or
 * CDN never serves the old cached file for it. The old object becomes an orphan that
 * DATA-15 cleans up (public.orphaned_storage_objects()).
 *
 * Uploads use upsert. A full image's name is the hash of its bytes, so writing it again
 * writes the same bytes (its thumbnail is encoded from the same pixels). The upsert
 * refreshes the object's updated_at, which restarts the orphan grace period when an admin
 * re-picks an image that was unreferenced.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import { AppError } from '../app-error';
import { normalizeError } from '../client';
import {
  buildImagePath,
  IMAGE_CACHE_CONTROL,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  THUMBNAIL_DIMENSION,
  thumbnailPathFor,
  type ImageBucket,
  type ImageMimeType,
  type ImageTarget,
} from './image-paths';
import {
  sha256Hex,
  type EncodedImage,
  type HashBytes,
  type ImageProcessor,
} from './image-processor';

export const DEFAULT_IMAGE_QUALITY = 0.82;

export interface UploadImageOptions<TSource> {
  client: Pick<SupabaseClient<Database>, 'storage'>;
  /** Bucket, folder and row id. For a new row, generate its id before uploading. */
  target: ImageTarget;
  /** The picked file, in whatever form `processor` reads (a File/Blob for the canvas processor). */
  source: TSource;
  processor: ImageProcessor<TSource>;
  /**
   * Lowercase hex SHA-256 of the bytes. Defaults to Web Crypto; React Native must pass one
   * (for example expo-crypto). Must be a real content hash: the name is reused on upsert.
   */
  hash?: HashBytes;
  /** Lossy quality from 0 to 1. Defaults to 0.82. */
  quality?: number;
}

export interface UploadedImage {
  bucket: ImageBucket;
  /** Object name inside the bucket. */
  name: string;
  /** Store this in the row's image column. */
  imagePath: string;
  /** Public URL of the full image. */
  url: string;
  /** Public URL of the 400 px thumbnail. */
  thumbnailUrl: string;
  contentType: ImageMimeType;
  width: number;
  height: number;
}

type StorageBucketApi = ReturnType<SupabaseClient<Database>['storage']['from']>;

const PERMISSION_MESSAGE = 'You do not have permission to perform this action';

/** Reads the HTTP status of a storage error: the response status, or statusCode in the body. */
function storageStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const fromBody = typeof statusCode === 'string' ? Number(statusCode) : statusCode;
  // storage-api often answers 400 and puts the real status in the body (413, 415, 403...).
  if (typeof fromBody === 'number' && Number.isFinite(fromBody)) {
    return fromBody;
  }
  return typeof status === 'number' ? status : undefined;
}

/** Maps a Storage API error to an AppError. Exported for tests and other storage callers. */
export function normalizeStorageError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  const status = storageStatus(error);
  // storage-js puts the body's code in `code` (InvalidMimeType); the raw body uses
  // `error: "invalid_mime_type"`.
  const { code, error: bodyError } = (error ?? {}) as { code?: unknown; error?: unknown };
  const mimeRejected = [code, bodyError].some(
    (value) => typeof value === 'string' && /^invalid_?mime_?type$/i.test(value)
  );
  if (status === 413) {
    return new AppError('This image is larger than 2 MB', 'IMAGE_TOO_LARGE', error);
  }
  if (status === 415 || mimeRejected) {
    return new AppError(
      'Only JPEG, PNG and WebP images are allowed',
      'IMAGE_TYPE_NOT_ALLOWED',
      error
    );
  }
  if (status === 401) {
    return new AppError('Your session has expired. Please sign in again', 'SESSION_EXPIRED', error);
  }
  if (status === 403) {
    return new AppError(PERMISSION_MESSAGE, 'PERMISSION_DENIED', error);
  }
  if (typeof status === 'number' && status >= 500) {
    return new AppError(
      'Something went wrong on our side. Please try again',
      'SERVER_ERROR',
      error
    );
  }
  if ((error as { name?: unknown } | null)?.name === 'StorageUnknownError') {
    // fetch failed: no HTTP response.
    return new AppError('Check your connection and try again', 'NETWORK_ERROR', error);
  }
  return normalizeError(error);
}

function checkSize(image: EncodedImage): void {
  if (image.bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError('This image is larger than 2 MB', 'IMAGE_TOO_LARGE', {
      bytes: image.bytes.byteLength,
    });
  }
}

async function putObject(
  bucket: StorageBucketApi,
  name: string,
  image: EncodedImage
): Promise<void> {
  const { error } = await bucket.upload(name, image.bytes, {
    cacheControl: IMAGE_CACHE_CONTROL,
    contentType: image.contentType,
    upsert: true,
  });
  if (error) {
    throw normalizeStorageError(error);
  }
}

export async function uploadImage<TSource>({
  client,
  target,
  source,
  processor,
  hash = sha256Hex,
  quality = DEFAULT_IMAGE_QUALITY,
}: UploadImageOptions<TSource>): Promise<UploadedImage> {
  const image = await processor.encode(source, { maxDimension: MAX_IMAGE_DIMENSION, quality });
  const thumbnail = await processor.encode(source, { maxDimension: THUMBNAIL_DIMENSION, quality });
  if (thumbnail.contentType !== image.contentType) {
    throw new AppError('The image could not be prepared', 'IMAGE_ENCODING_FAILED', {
      image: image.contentType,
      thumbnail: thumbnail.contentType,
    });
  }
  checkSize(image);
  checkSize(thumbnail);

  const location = buildImagePath(target, await hash(image.bytes), image.contentType);
  const thumbnailName = thumbnailPathFor(location.name);
  const bucket = client.storage.from(location.bucket);

  // The thumbnail goes first: if it fails, nothing points at a full image without one. If
  // the full image then fails, the thumbnail is an orphan that DATA-15 removes.
  await putObject(bucket, thumbnailName, thumbnail);
  await putObject(bucket, location.name, image);

  return {
    bucket: location.bucket,
    name: location.name,
    imagePath: location.imagePath,
    url: bucket.getPublicUrl(location.name).data.publicUrl,
    thumbnailUrl: bucket.getPublicUrl(thumbnailName).data.publicUrl,
    contentType: image.contentType,
    width: image.width,
    height: image.height,
  };
}

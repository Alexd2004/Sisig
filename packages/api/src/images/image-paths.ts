/**
 * Public image buckets and path convention (DATA-11).
 *
 * Stored `image_path` values are bucket-qualified object paths:
 *   menu-images/items/<item_id>/<sha256 hex>.webp
 * and the pre-generated list thumbnail sits next to the image:
 *   menu-images/items/<item_id>/<sha256 hex>.thumb.webp
 *
 * The storage.objects policies (migration create_public_image_storage_policies) enforce the
 * same folders and name pattern, so keep the two in step.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import { AppError } from '../app-error';

/** Folders each public bucket accepts. */
export const IMAGE_BUCKETS = {
  'menu-images': ['items', 'categories'],
  'content-images': ['rewards', 'banners', 'pages'],
} as const;

export type ImageBucket = keyof typeof IMAGE_BUCKETS;
export type ImageFolder<B extends ImageBucket = ImageBucket> = (typeof IMAGE_BUCKETS)[B][number];

/** Where an image belongs: the bucket, the folder and the row it illustrates. */
export type ImageTarget = {
  [B in ImageBucket]: { bucket: B; folder: ImageFolder<B>; entityId: string };
}[ImageBucket];

/** Bucket limit (storage.buckets.file_size_limit): 2 MB. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Bucket MIME allow-list (storage.buckets.allowed_mime_types). */
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** Longest side of the uploaded image, in pixels. */
export const MAX_IMAGE_DIMENSION = 1200;
/** Longest side of the pre-generated list thumbnail, in pixels. */
export const THUMBNAIL_DIMENSION = 400;
/** Cache-Control max-age in seconds (one year). Safe because names are content hashes. */
export const IMAGE_CACHE_CONTROL = '31536000';

/** A row id (lowercase UUID) or a lowercase slug. */
export const ENTITY_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** Lowercase hex SHA-256. */
export const CONTENT_HASH_PATTERN = /^[0-9a-f]{64}$/;

const EXTENSIONS: Record<ImageMimeType, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const IMAGE_EXTENSION = /\.(webp|jpg|png)$/;
const THUMBNAIL_SUFFIX = /\.thumb\.(webp|jpg|png)$/;

export interface ImageLocation {
  bucket: ImageBucket;
  /** Object name inside the bucket, e.g. `items/<id>/<hash>.webp`. */
  name: string;
  /** Value to store in the row's image column, e.g. `menu-images/items/<id>/<hash>.webp`. */
  imagePath: string;
}

function isImageBucket(value: string): value is ImageBucket {
  return Object.prototype.hasOwnProperty.call(IMAGE_BUCKETS, value);
}

/** Builds the content-hashed location of an image. Throws INVALID_IMAGE_TARGET on bad input. */
export function buildImagePath(
  target: ImageTarget,
  contentHash: string,
  contentType: ImageMimeType
): ImageLocation {
  const folders: readonly string[] = isImageBucket(target.bucket)
    ? IMAGE_BUCKETS[target.bucket]
    : [];
  if (!folders.includes(target.folder)) {
    throw new AppError('This image cannot be stored there', 'INVALID_IMAGE_TARGET', target);
  }
  if (!ENTITY_ID_PATTERN.test(target.entityId)) {
    throw new AppError('This image cannot be stored there', 'INVALID_IMAGE_TARGET', target);
  }
  if (!CONTENT_HASH_PATTERN.test(contentHash)) {
    throw new AppError('This image cannot be stored there', 'INVALID_IMAGE_TARGET', {
      contentHash,
    });
  }
  const extension = EXTENSIONS[contentType];
  if (!extension) {
    throw new AppError('This image type is not supported', 'IMAGE_TYPE_NOT_ALLOWED', {
      contentType,
    });
  }
  const name = `${target.folder}/${target.entityId}/${contentHash}.${extension}`;
  return { bucket: target.bucket, name, imagePath: `${target.bucket}/${name}` };
}

/** `.../<hash>.webp` -> `.../<hash>.thumb.webp`. Works on an image path or an object name. */
export function thumbnailPathFor(path: string): string {
  if (!IMAGE_EXTENSION.test(path) || THUMBNAIL_SUFFIX.test(path)) {
    throw new AppError('This is not an image path', 'INVALID_IMAGE_PATH', { path });
  }
  return path.replace(IMAGE_EXTENSION, '.thumb.$1');
}

/**
 * Splits a stored image path into bucket and object name. Returns null for anything else,
 * including a thumbnail path (rows store the full image's path, never its thumbnail).
 */
export function splitImagePath(imagePath: string): { bucket: ImageBucket; name: string } | null {
  const slash = imagePath.indexOf('/');
  if (slash <= 0) {
    return null;
  }
  const bucket = imagePath.slice(0, slash);
  const name = imagePath.slice(slash + 1);
  if (!isImageBucket(bucket) || !IMAGE_EXTENSION.test(name) || THUMBNAIL_SUFFIX.test(name)) {
    return null;
  }
  return { bucket, name };
}

export interface ImageUrls {
  /** Full image (at most 1200 px), for detail screens. */
  url: string;
  /** Pre-generated 400 px thumbnail, for lists. */
  thumbnailUrl: string;
}

/**
 * Public URLs for a stored image path, or null when the row has no image (or the value is
 * not a bucket path, such as a legacy full URL). Pure string building: no request is made.
 * Never uses the paid image-transformation endpoint.
 */
export function imageUrls(
  client: Pick<SupabaseClient<Database>, 'storage'>,
  imagePath: string | null | undefined
): ImageUrls | null {
  if (!imagePath) {
    return null;
  }
  const location = splitImagePath(imagePath);
  if (!location) {
    return null;
  }
  const bucket = client.storage.from(location.bucket);
  return {
    url: bucket.getPublicUrl(location.name).data.publicUrl,
    thumbnailUrl: bucket.getPublicUrl(thumbnailPathFor(location.name)).data.publicUrl,
  };
}

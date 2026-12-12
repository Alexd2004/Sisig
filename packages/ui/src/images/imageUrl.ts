import { PixelRatio } from 'react-native';

/** Supabase Storage rejects transform sizes above this many pixels. */
export const MAX_TRANSFORM_DIMENSION = 2500;

/** Above 3x the extra pixels are not visible on a phone, so requests stop there. */
const MAX_PIXEL_RATIO = 3;

export const DEFAULT_IMAGE_QUALITY = 70;

export type ImageResize = 'cover' | 'contain' | 'fill';

/** A request size in physical pixels. */
export interface ImageRequestSize {
  width: number;
  height: number;
}

export interface StorageImageOptions {
  /** Whether the project's Supabase plan has image transformations turned on. */
  enabled: boolean;
  /** 20 to 100. Defaults to 70. */
  quality?: number;
  /** Defaults to `cover`. */
  resize?: ImageResize;
}

/** pt to physical pixels for an image request: ratio capped at 3x, clamped to 1..2500. */
export function toPixels(pt: number, ratio: number = PixelRatio.get()): number {
  const px = Math.round(pt * Math.min(ratio, MAX_PIXEL_RATIO));
  return Math.min(MAX_TRANSFORM_DIMENSION, Math.max(1, px));
}

const PUBLIC_OBJECT = /^(https?:\/\/[^/?#]+)\/storage\/v1\/object\/public\/([^?#]+)(?:\?([^#]*))?$/;

/**
 * Rewrites a public Supabase Storage object URL to the image transformation
 * endpoint so the server returns a resized image:
 *
 *   https://x.supabase.co/storage/v1/object/public/menu/a.jpg
 *   -> https://x.supabase.co/storage/v1/render/image/public/menu/a.jpg?width=216&height=216&quality=70&resize=cover
 *
 * Any other URI (another host, a signed URL, a URL that already points at the
 * render endpoint, file: or data: URIs) is returned unchanged, as is everything
 * when `enabled` is false. Built with string matching because React Native 0.74's
 * URL implementation is incomplete.
 */
export function storageImageUrl(
  uri: string,
  size: ImageRequestSize,
  { enabled, quality = DEFAULT_IMAGE_QUALITY, resize = 'cover' }: StorageImageOptions
): string {
  if (!enabled) {
    return uri;
  }
  const match = PUBLIC_OBJECT.exec(uri);
  if (!match) {
    return uri;
  }
  const [, origin, path, existingQuery] = match;
  const params = `width=${size.width}&height=${size.height}&quality=${quality}&resize=${resize}`;
  const query = existingQuery ? `${existingQuery}&${params}` : params;
  return `${origin}/storage/v1/render/image/public/${path}?${query}`;
}

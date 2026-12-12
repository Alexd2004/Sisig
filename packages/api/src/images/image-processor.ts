/**
 * Image encoding contract for uploadImage() (DATA-11).
 *
 * packages/api runs in the browser (admin), React Native and Node, so it does not resize
 * images itself: the caller passes an ImageProcessor. createCanvasImageProcessor() is the
 * browser implementation; a React Native caller would wrap expo-image-manipulator.
 */
import { AppError } from '../app-error';
import type { ImageMimeType } from './image-paths';

export interface EncodeOptions {
  /** Longest side of the output, in pixels. Smaller images are never upscaled. */
  maxDimension: number;
  /** Lossy quality from 0 to 1 (ignored for PNG). */
  quality: number;
}

export interface EncodedImage {
  bytes: Uint8Array;
  contentType: ImageMimeType;
  width: number;
  height: number;
}

export interface ImageProcessor<TSource> {
  /** Resizes the source to fit `maxDimension` and encodes it, as WebP when the platform can. */
  encode(source: TSource, options: EncodeOptions): Promise<EncodedImage>;
}

/** Returns the lowercase hex digest used as the object name. */
export type HashBytes = (bytes: Uint8Array) => Promise<string>;

interface SubtleCryptoLike {
  digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
}

/** Builds a SHA-256 hasher over the given Web Crypto (exported for tests). */
export function createSha256Hex(getSubtle: () => SubtleCryptoLike | undefined): HashBytes {
  return async (bytes) => {
    const subtle = getSubtle();
    if (!subtle) {
      throw new AppError(
        'Image upload is not supported on this device',
        'UNSUPPORTED_PLATFORM',
        'crypto.subtle is not available; pass a hash function'
      );
    }
    const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
}

/**
 * SHA-256 of the bytes as lowercase hex, using Web Crypto (browsers, Node 19+).
 * Hermes (React Native) has no crypto.subtle: pass a `hash` to uploadImage() there.
 */
export const sha256Hex: HashBytes = createSha256Hex(
  () => (globalThis as { crypto?: { subtle?: SubtleCryptoLike } }).crypto?.subtle
);

/** Scales width and height down so the longest side is at most `max`. Never upscales. */
export function fitWithin(
  width: number,
  height: number,
  max: number
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) {
    return { width, height };
  }
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

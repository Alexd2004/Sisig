/**
 * Browser ImageProcessor (DATA-11) for the admin web app (CMS-01, CMS-04).
 *
 * Decodes the file with createImageBitmap, draws it on an OffscreenCanvas (or a <canvas>
 * when OffscreenCanvas is missing) at the target size and encodes WebP. A browser that
 * cannot encode WebP returns another type from the canvas; the image is then encoded as
 * PNG if the source was PNG (to keep transparency) and as JPEG otherwise.
 *
 * packages/api compiles without the DOM lib, so the browser APIs are typed structurally
 * here and read from globalThis.
 */
import { AppError } from '../app-error';
import type { ImageMimeType } from './image-paths';
import {
  fitWithin,
  type EncodeOptions,
  type EncodedImage,
  type ImageProcessor,
} from './image-processor';

/** A File or Blob. */
export interface BlobLike {
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface BitmapLike {
  readonly width: number;
  readonly height: number;
  close?(): void;
}

interface Context2DLike {
  drawImage(image: BitmapLike, dx: number, dy: number, dw: number, dh: number): void;
}

interface OffscreenCanvasLike {
  getContext(type: '2d'): Context2DLike | null;
  convertToBlob(options: { type: string; quality?: number }): Promise<BlobLike>;
}

interface HtmlCanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): Context2DLike | null;
  toBlob(callback: (blob: BlobLike | null) => void, type: string, quality?: number): void;
}

export interface CanvasGlobals {
  createImageBitmap?: (source: BlobLike) => Promise<BitmapLike>;
  OffscreenCanvas?: new (width: number, height: number) => OffscreenCanvasLike;
  document?: { createElement(tag: 'canvas'): HtmlCanvasLike };
}

function unsupported(detail: string): AppError {
  return new AppError(
    'Image upload is not supported in this browser',
    'UNSUPPORTED_PLATFORM',
    detail
  );
}

/** Creates the browser processor. `env` defaults to globalThis (override in tests). */
export function createCanvasImageProcessor(
  env: CanvasGlobals = globalThis as unknown as CanvasGlobals
): ImageProcessor<BlobLike> {
  async function render(
    bitmap: BitmapLike,
    width: number,
    height: number,
    type: string,
    quality: number
  ): Promise<BlobLike | null> {
    if (env.OffscreenCanvas) {
      const canvas = new env.OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw unsupported('no 2d context');
      context.drawImage(bitmap, 0, 0, width, height);
      return canvas.convertToBlob({ type, quality });
    }
    if (env.document) {
      const canvas = env.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw unsupported('no 2d context');
      context.drawImage(bitmap, 0, 0, width, height);
      return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    }
    throw unsupported('no canvas');
  }

  return {
    async encode(
      source: BlobLike,
      { maxDimension, quality }: EncodeOptions
    ): Promise<EncodedImage> {
      if (!env.createImageBitmap) {
        throw unsupported('no createImageBitmap');
      }
      let bitmap: BitmapLike;
      try {
        bitmap = await env.createImageBitmap(source);
      } catch (error) {
        throw new AppError('This file is not an image we can read', 'IMAGE_UNREADABLE', error);
      }
      try {
        const { width, height } = fitWithin(bitmap.width, bitmap.height, maxDimension);
        let blob = await render(bitmap, width, height, 'image/webp', quality);
        let contentType: ImageMimeType = 'image/webp';
        if (!blob || blob.type !== 'image/webp') {
          contentType = source.type === 'image/png' ? 'image/png' : 'image/jpeg';
          blob = await render(bitmap, width, height, contentType, quality);
        }
        if (!blob || blob.type !== contentType) {
          throw unsupported(`cannot encode ${contentType}`);
        }
        return { bytes: new Uint8Array(await blob.arrayBuffer()), contentType, width, height };
      } finally {
        bitmap.close?.();
      }
    },
  };
}

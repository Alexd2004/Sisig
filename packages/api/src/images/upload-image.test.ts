import { createHash, webcrypto } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { EncodedImage, ImageProcessor } from './image-processor';
import { normalizeStorageError, uploadImage } from './upload-image';
import type { ImageMimeType, ImageTarget } from './image-paths';

// CI runs Node 18, which has Web Crypto only as require('crypto').webcrypto (browsers and
// Node 19+ expose globalThis.crypto).
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

// No realtime in these tests; a stub transport keeps createClient working on Node 18,
// which has no global WebSocket.
const NO_REALTIME = { realtime: { transport: class {} as never } };

const ITEM_ID = '0b9c2f4e-1a2b-4c3d-8e9f-0123456789ab';
const TARGET: ImageTarget = { bucket: 'menu-images', folder: 'items', entityId: ITEM_ID };

type UploadResult = { data: unknown; error: unknown };

/** A real client for public URLs, with upload/remove replaced by mocks. */
function fakeClient(results: UploadResult[] = []) {
  const client = createClient('http://localhost:54321', 'anon-key', NO_REALTIME);
  const bucket = client.storage.from('menu-images');
  const upload = jest.fn(
    async (..._args: unknown[]) => results.shift() ?? { data: {}, error: null }
  );
  const remove = jest.fn(async () => ({ data: [], error: null }));
  const from = jest.fn(() => Object.assign(bucket, { upload, remove }));
  return { client: { storage: { from } } as never, upload, remove, from };
}

/** Encodes a fake image whose bytes depend on the source and the size. */
function fakeProcessor(type: ImageMimeType = 'image/webp', bytesFor?: (max: number) => number) {
  const encode = jest.fn(
    async (source: string, { maxDimension }: { maxDimension: number }): Promise<EncodedImage> => ({
      bytes: new Uint8Array(bytesFor ? bytesFor(maxDimension) : 8).fill(
        source.length + maxDimension
      ),
      contentType: type,
      width: maxDimension,
      height: Math.round(maxDimension / 2),
    })
  );
  return { encode } satisfies ImageProcessor<string>;
}

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('uploadImage', () => {
  it('uploads a 1200 px image and a 400 px thumbnail under the content hash and returns public URLs', async () => {
    const { client, upload, from } = fakeClient();
    const processor = fakeProcessor();

    const result = await uploadImage({ client, target: TARGET, source: 'photo', processor });

    expect(processor.encode).toHaveBeenCalledWith('photo', { maxDimension: 1200, quality: 0.82 });
    expect(processor.encode).toHaveBeenCalledWith('photo', { maxDimension: 400, quality: 0.82 });
    const mainBytes = (await processor.encode.mock.results[0].value).bytes;
    const hash = sha(mainBytes);
    expect(from).toHaveBeenCalledWith('menu-images');
    expect(upload).toHaveBeenNthCalledWith(2, `items/${ITEM_ID}/${hash}.webp`, mainBytes, {
      cacheControl: '31536000',
      contentType: 'image/webp',
      upsert: true,
    });
    expect(upload).toHaveBeenNthCalledWith(
      1,
      `items/${ITEM_ID}/${hash}.thumb.webp`,
      expect.any(Uint8Array),
      {
        cacheControl: '31536000',
        contentType: 'image/webp',
        upsert: true,
      }
    );
    expect(result).toEqual({
      bucket: 'menu-images',
      name: `items/${ITEM_ID}/${hash}.webp`,
      imagePath: `menu-images/items/${ITEM_ID}/${hash}.webp`,
      url: `http://localhost:54321/storage/v1/object/public/menu-images/items/${ITEM_ID}/${hash}.webp`,
      thumbnailUrl: `http://localhost:54321/storage/v1/object/public/menu-images/items/${ITEM_ID}/${hash}.thumb.webp`,
      contentType: 'image/webp',
      width: 1200,
      height: 600,
    });
  });

  it('gives a replacement image a new name and URL, so the old cached file is never served', async () => {
    const { client } = fakeClient();
    const first = await uploadImage({
      client,
      target: TARGET,
      source: 'old',
      processor: fakeProcessor(),
    });
    const second = await uploadImage({
      client,
      target: TARGET,
      source: 'newer',
      processor: fakeProcessor(),
    });
    expect(second.imagePath).not.toBe(first.imagePath);
    expect(second.url).not.toBe(first.url);
  });

  it('uses the injected hash function', async () => {
    const { client } = fakeClient();
    const hash = jest.fn(async () => 'f'.repeat(64));
    const result = await uploadImage({
      client,
      target: TARGET,
      source: 'x',
      processor: fakeProcessor(),
      hash,
    });
    expect(result.name).toBe(`items/${ITEM_ID}/${'f'.repeat(64)}.webp`);
  });

  it('uses the fallback extension when the platform cannot encode WebP', async () => {
    const { client } = fakeClient();
    const result = await uploadImage({
      client,
      target: TARGET,
      source: 'x',
      processor: fakeProcessor('image/jpeg'),
    });
    expect(result.name).toMatch(/\.jpg$/);
    expect(result.thumbnailUrl).toMatch(/\.thumb\.jpg$/);
  });

  it('refuses an image over 2 MB before any upload', async () => {
    const { client, upload } = fakeClient();
    const processor = fakeProcessor('image/webp', () => 2 * 1024 * 1024 + 1);
    await expect(
      uploadImage({ client, target: TARGET, source: 'x', processor })
    ).rejects.toMatchObject({
      code: 'IMAGE_TOO_LARGE',
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('uploads the thumbnail first and stops when it fails, so no row can point at an image without one', async () => {
    const failure = {
      data: null,
      error: { name: 'StorageApiError', status: 400, statusCode: '403' },
    };
    const { client, upload, remove } = fakeClient([failure]);
    await expect(
      uploadImage({ client, target: TARGET, source: 'x', processor: fakeProcessor() })
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][0]).toMatch(/\.thumb\.webp$/);
    expect(remove).not.toHaveBeenCalled();
  });

  it('reports a failed full-image upload', async () => {
    const failure = {
      data: null,
      error: { name: 'StorageApiError', status: 400, statusCode: '413' },
    };
    const { client } = fakeClient([{ data: {}, error: null }, failure]);
    await expect(
      uploadImage({ client, target: TARGET, source: 'x', processor: fakeProcessor() })
    ).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
  });

  it('rejects a thumbnail encoded as a different type', async () => {
    const { client, upload } = fakeClient();
    const processor = {
      encode: jest.fn(async (_: string, { maxDimension }: { maxDimension: number }) => ({
        bytes: new Uint8Array(4),
        contentType: (maxDimension === 400 ? 'image/jpeg' : 'image/webp') as ImageMimeType,
        width: maxDimension,
        height: maxDimension,
      })),
    };
    await expect(
      uploadImage({ client, target: TARGET, source: 'x', processor })
    ).rejects.toMatchObject({
      code: 'IMAGE_ENCODING_FAILED',
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('rejects an invalid target before any upload', async () => {
    const { client, upload } = fakeClient();
    await expect(
      uploadImage({
        client,
        target: { bucket: 'menu-images', folder: 'items', entityId: 'Not An Id' },
        source: 'x',
        processor: fakeProcessor(),
      })
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE_TARGET' });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('normalizeStorageError', () => {
  // Bodies as returned by storage-api (checked against the local stack): HTTP 400 with the
  // real status in statusCode.
  it.each([
    [{ status: 400, statusCode: '413', error: 'Payload too large' }, 'IMAGE_TOO_LARGE'],
    [{ status: 400, statusCode: '415', error: 'invalid_mime_type' }, 'IMAGE_TYPE_NOT_ALLOWED'],
    [{ status: 400, error: 'invalid_mime_type' }, 'IMAGE_TYPE_NOT_ALLOWED'],
    // What storage-js builds when the body has a code but no statusCode.
    [
      {
        name: 'StorageApiError',
        status: 400,
        statusCode: 'InvalidMimeType',
        code: 'InvalidMimeType',
      },
      'IMAGE_TYPE_NOT_ALLOWED',
    ],
    [{ status: 401 }, 'SESSION_EXPIRED'],
    [{ status: 400, statusCode: '403', error: 'Unauthorized' }, 'PERMISSION_DENIED'],
    [{ status: 403 }, 'PERMISSION_DENIED'],
    [{ status: 502 }, 'SERVER_ERROR'],
    [{ name: 'StorageUnknownError', message: 'fetch failed' }, 'NETWORK_ERROR'],
    [{ status: 400, statusCode: '400', error: 'InvalidKey' }, 'UNKNOWN_ERROR'],
  ])('maps %j to %s', (error, code) => {
    expect(normalizeStorageError(error).code).toBe(code);
  });
});

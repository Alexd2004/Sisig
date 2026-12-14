import {
  createCanvasImageProcessor,
  type BlobLike,
  type CanvasGlobals,
} from './canvas-image-processor';

function blob(type: string, bytes = [1, 2, 3]): BlobLike {
  return { type, arrayBuffer: async () => new Uint8Array(bytes).buffer };
}

/** A fake browser: records canvas sizes and encodes only the types in `encodable`. */
function fakeBrowser(
  source: { width: number; height: number },
  encodable: string[],
  offscreen = true
) {
  const calls: { width: number; height: number; type: string; quality?: number }[] = [];
  const closed = { count: 0 };
  const encode = (width: number, height: number, type: string, quality?: number): BlobLike => {
    calls.push({ width, height, type, quality });
    // Like browsers, fall back to PNG for a type the canvas cannot encode.
    return blob(encodable.includes(type) ? type : 'image/png', [width % 256, height % 256]);
  };
  const context = { drawImage: jest.fn() };
  const env: CanvasGlobals = {
    createImageBitmap: async () => ({ ...source, close: () => void closed.count++ }),
  };
  if (offscreen) {
    env.OffscreenCanvas = class {
      constructor(
        private width: number,
        private height: number
      ) {}
      getContext() {
        return context;
      }
      async convertToBlob({ type, quality }: { type: string; quality?: number }) {
        return encode(this.width, this.height, type, quality);
      }
    };
  } else {
    env.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob(callback, type, quality) {
          callback(encode(this.width, this.height, type, quality));
        },
      }),
    };
  }
  return { env, calls, closed, context };
}

describe('createCanvasImageProcessor', () => {
  it('resizes to the maximum dimension and encodes WebP when supported', async () => {
    const { env, calls, closed } = fakeBrowser({ width: 3000, height: 2000 }, [
      'image/webp',
      'image/jpeg',
    ]);
    const result = await createCanvasImageProcessor(env).encode(blob('image/jpeg'), {
      maxDimension: 1200,
      quality: 0.8,
    });
    expect(result).toMatchObject({ contentType: 'image/webp', width: 1200, height: 800 });
    expect(result.bytes).toEqual(new Uint8Array([1200 % 256, 800 % 256]));
    expect(calls).toEqual([{ width: 1200, height: 800, type: 'image/webp', quality: 0.8 }]);
    expect(closed.count).toBe(1);
  });

  it('falls back to JPEG when the browser cannot encode WebP', async () => {
    const { env, calls } = fakeBrowser({ width: 500, height: 500 }, ['image/jpeg']);
    const result = await createCanvasImageProcessor(env).encode(blob('image/jpeg'), {
      maxDimension: 400,
      quality: 0.8,
    });
    expect(result).toMatchObject({ contentType: 'image/jpeg', width: 400, height: 400 });
    expect(calls.map((c) => c.type)).toEqual(['image/webp', 'image/jpeg']);
  });

  it('falls back to PNG for a PNG source, keeping transparency', async () => {
    const { env } = fakeBrowser({ width: 100, height: 50 }, ['image/jpeg']);
    const result = await createCanvasImageProcessor(env).encode(blob('image/png'), {
      maxDimension: 1200,
      quality: 0.8,
    });
    expect(result).toMatchObject({ contentType: 'image/png', width: 100, height: 50 });
  });

  it('uses a <canvas> element when OffscreenCanvas is missing', async () => {
    const { env, calls } = fakeBrowser({ width: 2400, height: 1200 }, ['image/webp'], false);
    const result = await createCanvasImageProcessor(env).encode(blob('image/webp'), {
      maxDimension: 1200,
      quality: 0.8,
    });
    expect(result).toMatchObject({ contentType: 'image/webp', width: 1200, height: 600 });
    expect(calls).toHaveLength(1);
  });

  it('reports an unreadable file', async () => {
    const env: CanvasGlobals = {
      createImageBitmap: async () => {
        throw new Error('decode failed');
      },
    };
    await expect(
      createCanvasImageProcessor(env).encode(blob('image/jpeg'), {
        maxDimension: 1200,
        quality: 0.8,
      })
    ).rejects.toMatchObject({ code: 'IMAGE_UNREADABLE' });
  });

  it('reports an unsupported environment', async () => {
    await expect(
      createCanvasImageProcessor({}).encode(blob('image/jpeg'), {
        maxDimension: 1200,
        quality: 0.8,
      })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_PLATFORM' });
  });
});

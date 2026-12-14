import { createHash, webcrypto } from 'node:crypto';
import { createSha256Hex, fitWithin, sha256Hex } from './image-processor';

// CI runs Node 18, which has Web Crypto only as require('crypto').webcrypto (browsers and
// Node 19+ expose globalThis.crypto).
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

describe('fitWithin', () => {
  it('scales the longest side down to the maximum, keeping the aspect ratio', () => {
    expect(fitWithin(4000, 3000, 1200)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(3000, 4000, 1200)).toEqual({ width: 900, height: 1200 });
    expect(fitWithin(4000, 3000, 400)).toEqual({ width: 400, height: 300 });
  });

  it('never upscales', () => {
    expect(fitWithin(800, 600, 1200)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1200, 1200, 1200)).toEqual({ width: 1200, height: 1200 });
  });

  it('keeps at least one pixel on the short side', () => {
    expect(fitWithin(10000, 2, 400)).toEqual({ width: 400, height: 1 });
  });
});

describe('sha256Hex', () => {
  it('returns the lowercase hex SHA-256 of the bytes', async () => {
    const bytes = new TextEncoder().encode('sisig');
    expect(await sha256Hex(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'));
  });

  it('fails with UNSUPPORTED_PLATFORM when Web Crypto is missing', async () => {
    await expect(createSha256Hex(() => undefined)(new Uint8Array([1]))).rejects.toMatchObject({
      code: 'UNSUPPORTED_PLATFORM',
    });
  });
});

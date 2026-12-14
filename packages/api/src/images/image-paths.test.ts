import { createClient } from '@supabase/supabase-js';
import { AppError } from '../app-error';
import {
  buildImagePath,
  IMAGE_BUCKETS,
  imageUrls,
  splitImagePath,
  thumbnailPathFor,
  type ImageTarget,
} from './image-paths';

// No realtime in these tests; a stub transport keeps createClient working on Node 18,
// which has no global WebSocket.
const NO_REALTIME = { realtime: { transport: class {} as never } };

const ITEM_ID = '0b9c2f4e-1a2b-4c3d-8e9f-0123456789ab';
const HASH = 'a'.repeat(64);

describe('buildImagePath', () => {
  it('builds the bucket-qualified, content-hashed path', () => {
    expect(
      buildImagePath(
        { bucket: 'menu-images', folder: 'items', entityId: ITEM_ID },
        HASH,
        'image/webp'
      )
    ).toEqual({
      bucket: 'menu-images',
      name: `items/${ITEM_ID}/${HASH}.webp`,
      imagePath: `menu-images/items/${ITEM_ID}/${HASH}.webp`,
    });
  });

  it('uses jpg and png extensions for the fallback types', () => {
    const target: ImageTarget = { bucket: 'content-images', folder: 'pages', entityId: 'about-us' };
    expect(buildImagePath(target, HASH, 'image/jpeg').name).toBe(`pages/about-us/${HASH}.jpg`);
    expect(buildImagePath(target, HASH, 'image/png').name).toBe(`pages/about-us/${HASH}.png`);
  });

  it.each([
    [{ bucket: 'menu-images', folder: 'rewards', entityId: ITEM_ID }, HASH],
    [{ bucket: 'receipts', folder: 'items', entityId: ITEM_ID }, HASH],
    [{ bucket: 'menu-images', folder: 'items', entityId: ITEM_ID.toUpperCase() }, HASH],
    [{ bucket: 'menu-images', folder: 'items', entityId: '../x' }, HASH],
    [{ bucket: 'menu-images', folder: 'items', entityId: ITEM_ID }, 'A'.repeat(64)],
    [{ bucket: 'menu-images', folder: 'items', entityId: ITEM_ID }, 'abc'],
  ])('rejects target %j with hash %s', (target, hash) => {
    expect(() => buildImagePath(target as ImageTarget, hash, 'image/webp')).toThrow(
      expect.objectContaining({ code: 'INVALID_IMAGE_TARGET' })
    );
  });

  it('rejects a type outside the allow-list', () => {
    expect(() =>
      buildImagePath(
        { bucket: 'menu-images', folder: 'items', entityId: ITEM_ID },
        HASH,
        'image/gif' as never
      )
    ).toThrow(expect.objectContaining({ code: 'IMAGE_TYPE_NOT_ALLOWED' }));
  });

  it('matches the folder lists of the storage policies', () => {
    expect(IMAGE_BUCKETS).toEqual({
      'menu-images': ['items', 'categories'],
      'content-images': ['rewards', 'banners', 'pages'],
    });
  });
});

describe('thumbnailPathFor', () => {
  it('inserts .thumb before the extension', () => {
    expect(thumbnailPathFor(`menu-images/items/${ITEM_ID}/${HASH}.webp`)).toBe(
      `menu-images/items/${ITEM_ID}/${HASH}.thumb.webp`
    );
    expect(thumbnailPathFor(`items/${ITEM_ID}/${HASH}.jpg`)).toBe(
      `items/${ITEM_ID}/${HASH}.thumb.jpg`
    );
  });

  it('rejects a path that is not an image or is already a thumbnail', () => {
    expect(() => thumbnailPathFor('menu-images/items/x/readme.txt')).toThrow(AppError);
    expect(() => thumbnailPathFor(`items/x/${HASH}.thumb.webp`)).toThrow(AppError);
  });
});

describe('splitImagePath', () => {
  it('splits bucket and object name', () => {
    expect(splitImagePath(`content-images/banners/b1/${HASH}.png`)).toEqual({
      bucket: 'content-images',
      name: `banners/b1/${HASH}.png`,
    });
  });

  it.each([
    '',
    'items/x.webp',
    'receipts/a/b.webp',
    'https://cdn.example.com/a.webp',
    'menu-images/',
    `menu-images/items/x/${HASH}.thumb.webp`,
  ])('returns null for %j', (value) => {
    expect(splitImagePath(value)).toBeNull();
  });
});

describe('imageUrls', () => {
  const client = createClient('http://localhost:54321', 'anon-key', NO_REALTIME);

  it('returns the public object URLs for the image and its thumbnail, without transforms', () => {
    expect(imageUrls(client, `menu-images/items/${ITEM_ID}/${HASH}.webp`)).toEqual({
      url: `http://localhost:54321/storage/v1/object/public/menu-images/items/${ITEM_ID}/${HASH}.webp`,
      thumbnailUrl: `http://localhost:54321/storage/v1/object/public/menu-images/items/${ITEM_ID}/${HASH}.thumb.webp`,
    });
  });

  it('returns null when there is no usable image path', () => {
    expect(imageUrls(client, null)).toBeNull();
    expect(imageUrls(client, undefined)).toBeNull();
    expect(imageUrls(client, '')).toBeNull();
    expect(imageUrls(client, 'https://example.com/legacy.jpg')).toBeNull();
    expect(imageUrls(client, `menu-images/items/${ITEM_ID}/${HASH}.thumb.webp`)).toBeNull();
  });
});

import { PixelRatio } from 'react-native';
import { MAX_TRANSFORM_DIMENSION, storageImageUrl, toPixels } from './imageUrl';

const PUBLIC =
  'https://abc.supabase.co/storage/v1/object/public/menu-images/items/sisig%20plate.jpg';
const THUMB = { width: 216, height: 216 };

describe('toPixels', () => {
  it('multiplies by the pixel ratio and rounds', () => {
    expect(toPixels(72, 2)).toBe(144);
    expect(toPixels(72, 2.625)).toBe(189);
  });

  it('caps the ratio at 3x', () => {
    expect(toPixels(72, 4)).toBe(216);
  });

  it('clamps to the Supabase limit and to at least one pixel', () => {
    expect(toPixels(2000, 3)).toBe(MAX_TRANSFORM_DIMENSION);
    expect(toPixels(0, 3)).toBe(1);
  });

  it('uses the device pixel ratio by default', () => {
    const spy = jest.spyOn(PixelRatio, 'get').mockReturnValue(3);
    expect(toPixels(72)).toBe(216);
    spy.mockRestore();
  });
});

describe('storageImageUrl', () => {
  it('returns the URI unchanged when transformations are off', () => {
    expect(storageImageUrl(PUBLIC, THUMB, { enabled: false })).toBe(PUBLIC);
  });

  it('rewrites a public object URL to the render endpoint at the requested size', () => {
    expect(storageImageUrl(PUBLIC, THUMB, { enabled: true })).toBe(
      'https://abc.supabase.co/storage/v1/render/image/public/menu-images/items/sisig%20plate.jpg' +
        '?width=216&height=216&quality=70&resize=cover'
    );
  });

  it('keeps an existing query and honours quality and resize', () => {
    expect(
      storageImageUrl(`${PUBLIC}?v=3`, THUMB, { enabled: true, quality: 50, resize: 'contain' })
    ).toBe(
      'https://abc.supabase.co/storage/v1/render/image/public/menu-images/items/sisig%20plate.jpg' +
        '?v=3&width=216&height=216&quality=50&resize=contain'
    );
  });

  it('works for a local Supabase stack', () => {
    expect(
      storageImageUrl('http://127.0.0.1:54321/storage/v1/object/public/b/a.png', THUMB, {
        enabled: true,
      })
    ).toBe(
      'http://127.0.0.1:54321/storage/v1/render/image/public/b/a.png?width=216&height=216&quality=70&resize=cover'
    );
  });

  it.each([
    ['a signed URL', 'https://abc.supabase.co/storage/v1/object/sign/menu/a.jpg?token=t'],
    ['an existing render URL', 'https://abc.supabase.co/storage/v1/render/image/public/menu/a.jpg'],
    ['another host', 'https://cdn.example.com/a.jpg'],
    ['a file URI', 'file:///data/a.jpg'],
    ['a data URI', 'data:image/png;base64,AAAA'],
  ])('passes %s through unchanged', (_label, uri) => {
    expect(storageImageUrl(uri, THUMB, { enabled: true })).toBe(uri);
  });
});

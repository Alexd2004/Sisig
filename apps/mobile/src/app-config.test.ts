import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { brandColors } from '@sisig/ui';

/**
 * Guards the native brand config added in DSGN-07: app.json colours must match the
 * brand tokens, every referenced asset must exist, and the icons must have the sizes
 * and transparency the stores and launchers require.
 */
const APP_ROOT = join(__dirname, '..');
const { expo } = JSON.parse(readFileSync(join(APP_ROOT, 'app.json'), 'utf8'));

/** PNG IHDR: width and height at bytes 16-23, colour type at byte 25. */
function readPngHeader(relativePath: string): {
  width: number;
  height: number;
  colourType: number;
} {
  const bytes = readFileSync(join(APP_ROOT, relativePath));
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colourType: bytes[25],
  };
}

/** Chunk types in file order (each chunk: 4-byte length, 4-byte type, data, 4-byte CRC). */
function readPngChunkTypes(relativePath: string): string[] {
  const bytes = readFileSync(join(APP_ROOT, relativePath));
  const types: string[] = [];
  for (let offset = 8; offset + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    types.push(bytes.toString('ascii', offset + 4, offset + 8));
    offset += 12 + length;
  }
  return types;
}

const PNG_RGB = 2;
const PNG_RGBA = 6;
const PNG_PALETTE = 3;

describe('app.json brand config', () => {
  it('uses the brand colours for icon, splash and notification', () => {
    expect(expo.android.adaptiveIcon.backgroundColor).toBe(brandColors.white);
    expect(expo.notification.color).toBe(brandColors.red);
    for (const splash of [expo.splash, expo.ios.splash, expo.android.splash]) {
      expect(splash.backgroundColor).toBe(brandColors.white);
    }
    for (const splash of [expo.ios.splash, expo.android.splash]) {
      expect(splash.dark.backgroundColor).toBe(brandColors.black);
    }
  });

  it('references assets that exist', () => {
    const paths: string[] = [
      expo.icon,
      expo.splash.image,
      expo.ios.splash.image,
      expo.ios.splash.dark.image,
      expo.android.splash.image,
      expo.android.splash.dark.image,
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.monochromeImage,
      expo.notification.icon,
      expo.web.favicon,
    ];
    const missing = paths.filter((path) => !existsSync(join(APP_ROOT, path)));
    expect(missing).toEqual([]);
  });

  it('has a 1024px app icon with no transparency (App Store requirement)', () => {
    expect(readPngHeader(expo.icon)).toEqual({ width: 1024, height: 1024, colourType: PNG_RGB });
    // An RGB PNG can still carry transparency in a tRNS chunk.
    expect(readPngChunkTypes(expo.icon)).not.toContain('tRNS');
  });

  it('has 1024px Android adaptive foreground and monochrome layers', () => {
    for (const path of [
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.monochromeImage,
    ]) {
      const { width, height, colourType } = readPngHeader(path);
      expect({ width, height }).toEqual({ width: 1024, height: 1024 });
      expect([PNG_RGBA, PNG_PALETTE]).toContain(colourType);
    }
  });

  it('has a 96px notification icon with transparency', () => {
    expect(readPngHeader(expo.notification.icon)).toEqual({
      width: 96,
      height: 96,
      colourType: PNG_RGBA,
    });
  });
});

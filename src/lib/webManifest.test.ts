import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPLE_TOUCH_ICON, webManifest } from './webManifest';

// Width and height from a PNG's IHDR chunk.
function pngSize(publicPath: string): { width: number; height: number } {
  const file = readFileSync(new URL(`../../public/${publicPath}`, import.meta.url));
  expect(file.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}

describe('webManifest', () => {
  it('opens standalone from the Home Screen at the app root', () => {
    expect(webManifest).toMatchObject({
      display: 'standalone',
      start_url: '/',
      scope: '/',
    });
    expect(webManifest.name).toBeTruthy();
    expect(webManifest.short_name!.length).toBeLessThanOrEqual(12);
  });

  it('lists 192 and 512 px PNG icons that exist with those sizes', () => {
    const icons = webManifest.icons ?? [];
    for (const size of [192, 512]) {
      const icon = icons.find((i) => i.sizes === `${size}x${size}`);
      expect(icon, `${size} icon`).toBeDefined();
      expect(icon!.type).toBe('image/png');
      expect(pngSize(icon!.src)).toEqual({ width: size, height: size });
    }
  });

  it('has a 180 px apple-touch-icon for iOS', () => {
    expect(pngSize(APPLE_TOUCH_ICON)).toEqual({ width: 180, height: 180 });
  });
});

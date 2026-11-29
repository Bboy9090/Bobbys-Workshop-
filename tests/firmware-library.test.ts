import { describe, expect, it } from 'vitest';
import { FIRMWARE_SOURCE_LIBRARY, searchFirmwareSources } from '../src/lib/firmware-library';

describe('firmware source directory', () => {
  it('covers major OEM brands and historical devices without claiming package verification', () => {
    for (const brand of ['Apple', 'Samsung', 'Google Pixel', 'Motorola', 'Xiaomi', 'OnePlus', 'HUAWEI', 'TECNO', 'Fairphone']) {
      expect(FIRMWARE_SOURCE_LIBRARY.some(item => item.brand === brand)).toBe(true);
    }
    expect(FIRMWARE_SOURCE_LIBRARY.length).toBeGreaterThan(40);
  });
  it('offers searchable manufacturer and source metadata', () => {
    expect(searchFirmwareSources('pixel').length).toBe(2);
    expect(searchFirmwareSources('NONEXISTENT-XXX')).toHaveLength(0);
  });
  it('only permits HTTPS source links, or an explicit empty/manual-verification entry', () => {
    expect(FIRMWARE_SOURCE_LIBRARY.every(item => item.url ? item.url.startsWith('https://') : item.access === 'manual-verification')).toBe(true);
  });
});

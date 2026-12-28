import { isPlatform, PLATFORMS } from './index';

describe('isPlatform', () => {
  it('returns true for supported platforms', () => {
    for (const platform of PLATFORMS) {
      expect(isPlatform(platform)).toBe(true);
    }
  });

  it('returns false for unsupported or invalid values', () => {
    expect(isPlatform('olx')).toBe(false);
    expect(isPlatform('ALLEGRO')).toBe(false);
    expect(isPlatform('')).toBe(false);
    expect(isPlatform(null)).toBe(false);
    expect(isPlatform(undefined)).toBe(false);
    expect(isPlatform(123)).toBe(false);
  });
});

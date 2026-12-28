import {
  DatabaseStatus,
  isPlatform,
  PLATFORMS,
  ReadinessResponse,
} from './index';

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

describe('ReadinessResponse contract', () => {
  it('accepts valid up and down payloads', () => {
    const upStatus: DatabaseStatus = 'up';
    const downStatus: DatabaseStatus = 'down';

    const ready: ReadinessResponse = {
      status: 'ok',
      service: 'alert-cenowy-api',
      timestamp: new Date().toISOString(),
      database: upStatus,
    };
    const notReady: ReadinessResponse = {
      status: 'error',
      service: 'alert-cenowy-api',
      timestamp: new Date().toISOString(),
      database: downStatus,
    };

    expect(ready.database).toBe('up');
    expect(notReady.database).toBe('down');
  });
});

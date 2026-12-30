import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_CORS_ORIGIN,
  DEFAULT_JWT_ACCESS_EXPIRES_IN,
  DEFAULT_JWT_REFRESH_EXPIRES_IN,
  getAuthConfig,
  MIN_JWT_SECRET_LENGTH,
  validateAuthEnv,
} from './auth.config';

const VALID_ACCESS_SECRET = 'a'.repeat(MIN_JWT_SECRET_LENGTH);
const VALID_REFRESH_SECRET = 'b'.repeat(MIN_JWT_SECRET_LENGTH);

function createValidEnv(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    JWT_ACCESS_SECRET: VALID_ACCESS_SECRET,
    JWT_REFRESH_SECRET: VALID_REFRESH_SECRET,
    ...overrides,
  };
}

describe('validateAuthEnv & getAuthConfig', () => {
  it('applies defaults for optional TTL, cookieSecure (non-prod) and CORS_ORIGIN', () => {
    const env = createValidEnv({ NODE_ENV: 'development' });
    expect(validateAuthEnv(env)).toBe(env);

    const config = getAuthConfig(new ConfigService(env));
    expect(config).toEqual({
      accessSecret: VALID_ACCESS_SECRET,
      refreshSecret: VALID_REFRESH_SECRET,
      accessExpiresIn: DEFAULT_JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: DEFAULT_JWT_REFRESH_EXPIRES_IN,
      cookieSecure: false,
      corsOrigins: [DEFAULT_CORS_ORIGIN],
    });
  });

  it('defaults cookieSecure to true when NODE_ENV=production', () => {
    const env = createValidEnv({ NODE_ENV: 'production' });
    expect(getAuthConfig(new ConfigService(env)).cookieSecure).toBe(true);
  });

  it('allows explicit AUTH_COOKIE_SECURE=false even when NODE_ENV=production', () => {
    const env = createValidEnv({
      NODE_ENV: 'production',
      AUTH_COOKIE_SECURE: 'false',
    });
    expect(getAuthConfig(new ConfigService(env)).cookieSecure).toBe(false);
  });

  it('allows explicit AUTH_COOKIE_SECURE=true in non-production', () => {
    const env = createValidEnv({
      NODE_ENV: 'test',
      AUTH_COOKIE_SECURE: 'true',
    });
    expect(getAuthConfig(new ConfigService(env)).cookieSecure).toBe(true);
  });

  it('rejects invalid AUTH_COOKIE_SECURE values', () => {
    for (const invalid of ['yes', '1', '0', 'TRUE', 'False', 'maybe']) {
      expect(() =>
        validateAuthEnv(createValidEnv({ AUTH_COOKIE_SECURE: invalid })),
      ).toThrow(/AUTH_COOKIE_SECURE/);
    }
  });

  it('fails fast when JWT secrets are missing or too short without leaking secret values', () => {
    expect(() =>
      validateAuthEnv({ JWT_REFRESH_SECRET: VALID_REFRESH_SECRET }),
    ).toThrow(/JWT_ACCESS_SECRET/);
    expect(() =>
      validateAuthEnv({ JWT_ACCESS_SECRET: VALID_ACCESS_SECRET }),
    ).toThrow(/JWT_REFRESH_SECRET/);

    const shortSecret = 'too-short-secret-value-123';
    let shortSecretError: unknown;
    try {
      validateAuthEnv(createValidEnv({ JWT_ACCESS_SECRET: shortSecret }));
    } catch (error) {
      shortSecretError = error;
    }
    expect(shortSecretError).toBeInstanceOf(Error);
    expect((shortSecretError as Error).message).toContain('JWT_ACCESS_SECRET');
    expect((shortSecretError as Error).message).not.toContain(shortSecret);

    const paddedShort = `   ${'x'.repeat(31)}   `;
    expect(() =>
      validateAuthEnv(createValidEnv({ JWT_REFRESH_SECRET: paddedShort })),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('rejects identical access and refresh secrets without leaking them', () => {
    let identicalError: unknown;
    try {
      validateAuthEnv(
        createValidEnv({
          JWT_ACCESS_SECRET: VALID_ACCESS_SECRET,
          JWT_REFRESH_SECRET: `  ${VALID_ACCESS_SECRET}  `,
        }),
      );
    } catch (error) {
      identicalError = error;
    }
    expect(identicalError).toBeInstanceOf(Error);
    expect((identicalError as Error).message).toContain('JWT_ACCESS_SECRET');
    expect((identicalError as Error).message).not.toContain(
      VALID_ACCESS_SECRET,
    );
  });

  it('accepts valid TTL values and rejects invalid formats', () => {
    const env = createValidEnv({
      JWT_ACCESS_EXPIRES_IN: '900s',
      JWT_REFRESH_EXPIRES_IN: '14d',
    });
    const config = getAuthConfig(new ConfigService(env));
    expect(config.accessExpiresIn).toBe('900s');
    expect(config.refreshExpiresIn).toBe('14d');

    const numericEnv = createValidEnv({
      JWT_ACCESS_EXPIRES_IN: '600',
      JWT_REFRESH_EXPIRES_IN: '3600',
    });
    const numericConfig = getAuthConfig(new ConfigService(numericEnv));
    expect(numericConfig.accessExpiresIn).toBe(600);
    expect(numericConfig.refreshExpiresIn).toBe(3600);

    for (const badTtl of [
      '0s',
      '-5m',
      '15x',
      'abc',
      '1.5h',
      '999999999999999999999999d',
    ]) {
      expect(() =>
        validateAuthEnv(createValidEnv({ JWT_ACCESS_EXPIRES_IN: badTtl })),
      ).toThrow(/JWT_ACCESS_EXPIRES_IN/);
      expect(() =>
        validateAuthEnv(createValidEnv({ JWT_REFRESH_EXPIRES_IN: badTtl })),
      ).toThrow(/JWT_REFRESH_EXPIRES_IN/);
    }
  });

  it('parses single and comma-separated CORS origins with trimming', () => {
    const env = createValidEnv({
      CORS_ORIGIN: '  http://localhost:5173 , https://app.example.com  ',
    });
    const config = getAuthConfig(new ConfigService(env));
    expect(config.corsOrigins).toEqual([
      'http://localhost:5173',
      'https://app.example.com',
    ]);
  });

  it('rejects wildcard and malformed CORS_ORIGIN entries', () => {
    for (const invalid of [
      '*',
      'https://*.example.com',
      'http://localhost:5173,*',
      'ftp://example.com',
      'http://localhost:5173/',
      'http://localhost:5173/path',
      'http://localhost:5173?foo=bar',
      'not-a-url',
      ' , ',
    ]) {
      expect(() =>
        validateAuthEnv(createValidEnv({ CORS_ORIGIN: invalid })),
      ).toThrow(/CORS_ORIGIN/);
    }
  });
});

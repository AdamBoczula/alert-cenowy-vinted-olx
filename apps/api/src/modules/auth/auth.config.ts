import type { ConfigService } from '@nestjs/config';
import type { JwtSignOptions } from '@nestjs/jwt';

export const MIN_JWT_SECRET_LENGTH = 32;
export const DEFAULT_JWT_ACCESS_EXPIRES_IN = '15m';
export const DEFAULT_JWT_REFRESH_EXPIRES_IN = '7d';
export const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';
export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

const TTL_DURATION_PATTERN = /^(\d+)(ms|s|m|h|d)$/;
const TTL_SECONDS_PATTERN = /^\d+$/;

export type JwtExpiresIn = NonNullable<JwtSignOptions['expiresIn']>;

export interface AuthConfig {
  accessSecret: string;
  refreshSecret: string;
  accessExpiresIn: JwtExpiresIn;
  refreshExpiresIn: JwtExpiresIn;
  cookieSecure: boolean;
  corsOrigins: string[];
}

type EnvGetter = (key: string) => unknown;

function readOptionalString(
  getter: EnvGetter,
  key: string,
): string | undefined {
  const raw = getter(key);
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new Error(`${key} must be a string`);
  }
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function readJwtSecret(getter: EnvGetter, key: string): string {
  const value = readOptionalString(getter, key);
  if (!value) {
    throw new Error(`${key} is required`);
  }
  if (value.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `${key} must be at least ${MIN_JWT_SECRET_LENGTH} characters long`,
    );
  }
  return value;
}

function readJwtExpiresIn(
  getter: EnvGetter,
  key: string,
  fallback: string,
): JwtExpiresIn {
  const value = readOptionalString(getter, key) ?? fallback;

  if (TTL_SECONDS_PATTERN.test(value)) {
    const seconds = Number(value);
    if (!Number.isSafeInteger(seconds) || seconds <= 0) {
      throw new Error(`${key} must be a positive duration`);
    }
    return seconds;
  }

  const match = TTL_DURATION_PATTERN.exec(value);
  const amount = match ? Number(match[1]) : Number.NaN;
  if (!match || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(
      `${key} must be a positive integer or match <number>(ms|s|m|h|d)`,
    );
  }

  return value as JwtExpiresIn;
}

function readCookieSecure(getter: EnvGetter): boolean {
  const raw = readOptionalString(getter, 'AUTH_COOKIE_SECURE');
  if (raw === undefined) {
    return readOptionalString(getter, 'NODE_ENV') === 'production';
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }
  throw new Error('AUTH_COOKIE_SECURE must be either "true" or "false"');
}

function parseCorsOrigins(getter: EnvGetter): string[] {
  const raw = readOptionalString(getter, 'CORS_ORIGIN') ?? DEFAULT_CORS_ORIGIN;
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    throw new Error('CORS_ORIGIN must specify at least one explicit origin');
  }

  return entries.map((entry) => {
    if (entry.includes('*')) {
      throw new Error('CORS_ORIGIN must not contain wildcard "*" patterns');
    }

    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(
        'CORS_ORIGIN entries must be valid http:// or https:// origins',
      );
    }

    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.origin !== entry
    ) {
      throw new Error(
        'CORS_ORIGIN entries must be exact http:// or https:// origins without paths or trailing slashes',
      );
    }

    return parsed.origin;
  });
}

function parseAuthConfig(getter: EnvGetter): AuthConfig {
  const accessSecret = readJwtSecret(getter, 'JWT_ACCESS_SECRET');
  const refreshSecret = readJwtSecret(getter, 'JWT_REFRESH_SECRET');

  if (accessSecret === refreshSecret) {
    throw new Error(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different',
    );
  }

  return {
    accessSecret,
    refreshSecret,
    accessExpiresIn: readJwtExpiresIn(
      getter,
      'JWT_ACCESS_EXPIRES_IN',
      DEFAULT_JWT_ACCESS_EXPIRES_IN,
    ),
    refreshExpiresIn: readJwtExpiresIn(
      getter,
      'JWT_REFRESH_EXPIRES_IN',
      DEFAULT_JWT_REFRESH_EXPIRES_IN,
    ),
    cookieSecure: readCookieSecure(getter),
    corsOrigins: parseCorsOrigins(getter),
  };
}

export function validateAuthEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  parseAuthConfig((key) => config[key]);
  return config;
}

export function getAuthConfig(configService: ConfigService): AuthConfig {
  return parseAuthConfig((key) => configService.get<unknown>(key));
}

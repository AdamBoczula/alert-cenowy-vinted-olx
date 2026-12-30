export const SWAGGER_DOCS_PATH = 'docs';
export const SWAGGER_JSON_PATH = 'docs-json';
export const SWAGGER_BEARER_SECURITY_NAME = 'bearer';
export const SWAGGER_COOKIE_SECURITY_NAME = 'refresh_token';
export const SWAGGER_TITLE = 'Alert Cenowy API';
export const SWAGGER_VERSION = '0.1.0';
export const SWAGGER_SITE_TITLE = 'Alert Cenowy API — Swagger UI';

const INVALID_SWAGGER_ENABLED_MESSAGE =
  'SWAGGER_ENABLED must be either "true" or "false"';

export interface SwaggerConfig {
  enabled: boolean;
}

function readOptionalTrimmedString(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export function isSwaggerEnabled(env: Record<string, unknown>): boolean {
  const rawEnabled = env['SWAGGER_ENABLED'];

  if (rawEnabled !== undefined && rawEnabled !== null) {
    if (typeof rawEnabled !== 'string') {
      throw new Error(INVALID_SWAGGER_ENABLED_MESSAGE);
    }

    const trimmed = rawEnabled.trim();
    if (trimmed.length > 0) {
      if (trimmed === 'true') {
        return true;
      }
      if (trimmed === 'false') {
        return false;
      }
      throw new Error(INVALID_SWAGGER_ENABLED_MESSAGE);
    }
  }

  return readOptionalTrimmedString(env['NODE_ENV']) !== 'production';
}

export function parseSwaggerConfig(
  env: Record<string, unknown>,
): SwaggerConfig {
  return {
    enabled: isSwaggerEnabled(env),
  };
}

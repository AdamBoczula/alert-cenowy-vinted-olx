// Test-only fallback environment values for API E2E suites.
// Production code enforces fail-fast validation in apps/api/src/modules/auth/auth.config.ts.
process.env.JWT_ACCESS_SECRET ??=
  'test-only-access-secret-do-not-use-in-prod-32chars';
process.env.JWT_REFRESH_SECRET ??=
  'test-only-refresh-secret-do-not-use-in-prod-32chars';
process.env.AUTH_COOKIE_SECURE ??= 'false';
process.env.CORS_ORIGIN ??= 'http://localhost:5173';

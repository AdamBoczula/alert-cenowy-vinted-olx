import {
  type ApiErrorResponse,
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  AUTH_REFRESH_TOKEN_MAX_LENGTH,
  AuthResponse,
  AuthUser,
  DatabaseStatus,
  isPlatform,
  LoginRequest,
  PLATFORMS,
  ReadinessResponse,
  RegisterRequest,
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

describe('auth re-exports', () => {
  it('re-exports auth policy constants and contract types from package root', () => {
    expect(AUTH_PASSWORD_MIN_LENGTH).toBe(8);
    expect(AUTH_PASSWORD_MAX_LENGTH).toBe(128);
    expect(AUTH_EMAIL_MAX_LENGTH).toBe(254);
    expect(AUTH_REFRESH_TOKEN_MAX_LENGTH).toBe(2048);

    const user: AuthUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'jan@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const response: AuthResponse = { user, accessToken: 'token' };
    const register: RegisterRequest = {
      email: 'jan@example.com',
      password: 'Password123',
    };
    const login: LoginRequest = {
      email: 'jan@example.com',
      password: 'Password123',
    };

    expect(response.user.email).toBe(user.email);
    expect(register.email).toBe(login.email);
  });
});

describe('api-error re-exports', () => {
  it('re-exports ApiErrorResponse contract type from package root', () => {
    const singleError: ApiErrorResponse = {
      statusCode: 401,
      message: 'Invalid credentials',
      error: 'Unauthorized',
    };
    const listError: ApiErrorResponse = {
      statusCode: 400,
      message: ['email must be an email'],
    };

    expect(singleError.statusCode).toBe(401);
    expect(listError.message).toEqual(['email must be an email']);
  });
});

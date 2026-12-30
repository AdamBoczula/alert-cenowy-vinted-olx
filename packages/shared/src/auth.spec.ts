import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  AUTH_REFRESH_TOKEN_MAX_LENGTH,
  AuthResponse,
  AuthUser,
  LoginRequest,
  RegisterRequest,
} from './auth';

describe('auth policy constants', () => {
  it('defines NIST-aligned password, email and refresh token length limits', () => {
    expect(AUTH_PASSWORD_MIN_LENGTH).toBe(8);
    expect(AUTH_PASSWORD_MAX_LENGTH).toBe(128);
    expect(AUTH_EMAIL_MAX_LENGTH).toBe(254);
    expect(AUTH_REFRESH_TOKEN_MAX_LENGTH).toBe(2048);
  });
});

describe('auth contracts', () => {
  it('exposes AuthUser, AuthResponse without refreshToken, RegisterRequest and LoginRequest', () => {
    const user: AuthUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'jan@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const response: AuthResponse = {
      user,
      accessToken: 'jwt-access-token',
    };
    const registerRequest: RegisterRequest = {
      email: 'jan@example.com',
      password: 'BezpieczneHaslo123',
    };
    const loginRequest: LoginRequest = {
      email: 'jan@example.com',
      password: 'BezpieczneHaslo123',
    };

    type HasRefreshToken = 'refreshToken' extends keyof AuthResponse
      ? true
      : false;
    const authResponseHasRefreshToken: HasRefreshToken = false;

    expect(authResponseHasRefreshToken).toBe(false);
    expect(Object.keys(response).sort()).toEqual(['accessToken', 'user']);
    expect('refreshToken' in response).toBe(false);
    expect(response.user).toEqual(user);
    expect(registerRequest.email).toBe('jan@example.com');
    expect(loginRequest.email).toBe('jan@example.com');
  });
});

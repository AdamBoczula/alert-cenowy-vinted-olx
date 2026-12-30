import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import type { Request, Response } from 'express';
import {
  AUTH_REFRESH_TOKEN_MAX_LENGTH,
  type AuthUser,
} from '@alert-cenowy/shared';
import { getAuthConfig } from './auth.config';
import { AuthController } from './auth.controller';
import type { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
} from './utils/refresh-token-cookie';

const TEST_USER: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'jan@example.com',
  createdAt: '2026-01-01T12:00:00.000Z',
};

const FUTURE_EXPIRY = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

function createMockResponse() {
  const cookie = jest.fn();
  const clearCookie = jest.fn();
  const res = { cookie, clearCookie } as unknown as Response;
  return { res, cookie, clearCookie };
}

function createRequest(cookies?: unknown): Request {
  return { cookies } as unknown as Request;
}

function createController(cookieSecure: 'true' | 'false' = 'false') {
  const authService: jest.Mocked<AuthService> = {
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  } as unknown as jest.Mocked<AuthService>;

  const configService = new ConfigService({
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    AUTH_COOKIE_SECURE: cookieSecure,
    CORS_ORIGIN: 'http://localhost:5173',
  });

  const controller = new AuthController(
    authService,
    getAuthConfig(configService),
  );
  return { controller, authService };
}

describe('AuthController', () => {
  it('register sets HttpOnly refresh cookie and returns AuthResponse without refreshToken', async () => {
    const { controller, authService } = createController('true');
    const { res, cookie } = createMockResponse();
    authService.register.mockResolvedValue({
      user: TEST_USER,
      accessToken: 'at-1',
      refreshToken: 'rt-1',
      refreshExpiresAt: FUTURE_EXPIRY,
    });

    const result = await controller.register(
      { email: 'jan@example.com', password: 'Password123' },
      res,
    );

    expect(result).toEqual({ user: TEST_USER, accessToken: 'at-1' });
    expect('refreshToken' in result).toBe(false);
    expect(cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'rt-1',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: REFRESH_TOKEN_COOKIE_PATH,
        maxAge: expect.any(Number) as number,
      }),
    );
  });

  it('login sets HttpOnly refresh cookie and returns AuthResponse without refreshToken', async () => {
    const { controller, authService } = createController('false');
    const { res, cookie } = createMockResponse();
    authService.login.mockResolvedValue({
      user: TEST_USER,
      accessToken: 'at-2',
      refreshToken: 'rt-2',
      refreshExpiresAt: FUTURE_EXPIRY,
    });

    const result = await controller.login(
      { email: 'jan@example.com', password: 'Password123' },
      res,
    );

    expect(result).toEqual({ user: TEST_USER, accessToken: 'at-2' });
    expect('refreshToken' in result).toBe(false);
    expect(cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'rt-2',
      expect.objectContaining({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: REFRESH_TOKEN_COOKIE_PATH,
      }),
    );
  });

  it('refresh rotates cookie and returns AuthResponse without refreshToken', async () => {
    const { controller, authService } = createController('false');
    const { res, cookie, clearCookie } = createMockResponse();
    authService.refresh.mockResolvedValue({
      user: TEST_USER,
      accessToken: 'at-3',
      refreshToken: 'rt-3',
      refreshExpiresAt: FUTURE_EXPIRY,
    });

    const result = await controller.refresh(
      createRequest({ [REFRESH_TOKEN_COOKIE_NAME]: 'rt-2' }),
      res,
    );

    expect(authService.refresh).toHaveBeenCalledWith('rt-2');
    expect(clearCookie).not.toHaveBeenCalled();
    expect(result).toEqual({ user: TEST_USER, accessToken: 'at-3' });
    expect('refreshToken' in result).toBe(false);
    expect(cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'rt-3',
      expect.objectContaining({
        httpOnly: true,
        path: REFRESH_TOKEN_COOKIE_PATH,
      }),
    );
  });

  it('refresh clears cookie and throws 401 for missing, blank, or overly long cookie without calling service', async () => {
    const { controller, authService } = createController('true');
    const invalidCookies: unknown[] = [
      undefined,
      {},
      { [REFRESH_TOKEN_COOKIE_NAME]: '' },
      { [REFRESH_TOKEN_COOKIE_NAME]: '   ' },
      {
        [REFRESH_TOKEN_COOKIE_NAME]: 'x'.repeat(
          AUTH_REFRESH_TOKEN_MAX_LENGTH + 1,
        ),
      },
    ];

    for (const cookies of invalidCookies) {
      const { res, clearCookie } = createMockResponse();
      await expect(
        controller.refresh(createRequest(cookies), res),
      ).rejects.toThrow(UnauthorizedException);
      expect(clearCookie).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: REFRESH_TOKEN_COOKIE_PATH,
      });
    }

    expect(authService.refresh).not.toHaveBeenCalled();
  });

  it('refresh clears cookie on every UnauthorizedException from AuthService', async () => {
    const { controller, authService } = createController('false');
    const { res, clearCookie } = createMockResponse();
    authService.refresh.mockRejectedValue(
      new UnauthorizedException('Invalid or expired refresh token'),
    );

    await expect(
      controller.refresh(
        createRequest({ [REFRESH_TOKEN_COOKIE_NAME]: 'revoked-token' }),
        res,
      ),
    ).rejects.toThrow(UnauthorizedException);

    expect(clearCookie).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, {
      httpOnly: true,
      secure: false,
      sameSite: 'strict',
      path: REFRESH_TOKEN_COOKIE_PATH,
    });
  });

  it('logout always clears cookie and calls AuthService only for valid-length non-empty tokens', async () => {
    const { controller, authService } = createController('false');

    const skipCases: unknown[] = [
      undefined,
      {},
      { [REFRESH_TOKEN_COOKIE_NAME]: '' },
      { [REFRESH_TOKEN_COOKIE_NAME]: '   ' },
      {
        [REFRESH_TOKEN_COOKIE_NAME]: 'x'.repeat(
          AUTH_REFRESH_TOKEN_MAX_LENGTH + 1,
        ),
      },
    ];

    for (const cookies of skipCases) {
      const { res, clearCookie } = createMockResponse();
      await expect(
        controller.logout(createRequest(cookies), res),
      ).resolves.toBeUndefined();
      expect(clearCookie).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, {
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: REFRESH_TOKEN_COOKIE_PATH,
      });
    }
    expect(authService.logout).not.toHaveBeenCalled();

    const { res, clearCookie } = createMockResponse();
    await expect(
      controller.logout(
        createRequest({ [REFRESH_TOKEN_COOKIE_NAME]: 'rt-valid' }),
        res,
      ),
    ).resolves.toBeUndefined();
    expect(clearCookie).toHaveBeenCalledTimes(1);
    expect(authService.logout).toHaveBeenCalledWith('rt-valid');
  });

  it('getMe returns the injected AuthUser', () => {
    const { controller } = createController();
    expect(controller.getMe(TEST_USER)).toEqual(TEST_USER);
  });

  it('declares expected HTTP status codes and JwtAuthGuard metadata', () => {
    const proto = AuthController.prototype;
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.login)).toBe(
      HttpStatus.OK,
    );
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.refresh)).toBe(
      HttpStatus.OK,
    );
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.logout)).toBe(
      HttpStatus.NO_CONTENT,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, proto.getMe)).toEqual([
      JwtAuthGuard,
    ]);
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, proto.register),
    ).toBeUndefined();
  });
});

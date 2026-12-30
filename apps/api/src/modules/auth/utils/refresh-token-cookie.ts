import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/auth';

function buildBaseCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: REFRESH_TOKEN_COOKIE_PATH,
  };
}

export function setRefreshTokenCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, token, {
    ...buildBaseCookieOptions(secure),
    maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
  });
}

export function clearRefreshTokenCookie(res: Response, secure: boolean): void {
  // Intentionally omit maxAge to avoid Express v5 deprecation warning.
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, buildBaseCookieOptions(secure));
}

export function extractRefreshTokenCookie(req: Request): string | undefined {
  const cookies: unknown = req.cookies;
  if (typeof cookies !== 'object' || cookies === null) {
    return undefined;
  }
  if (!Object.hasOwn(cookies, REFRESH_TOKEN_COOKIE_NAME)) {
    return undefined;
  }

  const value: unknown = (cookies as Record<string, unknown>)[
    REFRESH_TOKEN_COOKIE_NAME
  ];
  return typeof value === 'string' ? value : undefined;
}

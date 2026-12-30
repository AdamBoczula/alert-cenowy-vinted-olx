import type { CookieOptions, Request, Response } from 'express';
import {
  clearRefreshTokenCookie,
  extractRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
  setRefreshTokenCookie,
} from './refresh-token-cookie';

describe('refresh-token-cookie utils', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sets refresh_token cookie with strict security attributes and computed maxAge', () => {
    const cookieMock = jest.fn();
    const res = { cookie: cookieMock } as unknown as Response;
    const now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);

    const expiresAt = new Date(now + 60_000);
    setRefreshTokenCookie(res, 'rt-value', expiresAt, true);

    expect(cookieMock).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'rt-value',
      {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: REFRESH_TOKEN_COOKIE_PATH,
        maxAge: 60_000,
      },
    );
  });

  it('clamps negative maxAge to 0 when expiresAt is in the past', () => {
    const cookieMock = jest.fn();
    const res = { cookie: cookieMock } as unknown as Response;
    const now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(now);

    setRefreshTokenCookie(res, 'expired', new Date(now - 5_000), false);

    expect(cookieMock).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'expired',
      expect.objectContaining({ maxAge: 0, secure: false }),
    );
  });

  it('clears cookie with matching attributes and without maxAge (Express v5)', () => {
    const clearCookieMock = jest.fn();
    const res = { clearCookie: clearCookieMock } as unknown as Response;

    clearRefreshTokenCookie(res, true);

    expect(clearCookieMock).toHaveBeenCalledTimes(1);
    const [name, options] = clearCookieMock.mock.calls[0] as [
      string,
      CookieOptions,
    ];
    expect(name).toBe(REFRESH_TOKEN_COOKIE_NAME);
    expect(options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: REFRESH_TOKEN_COOKIE_PATH,
    });
    expect('maxAge' in options).toBe(false);
  });

  it('extracts refresh token string safely without assuming cookies shape', () => {
    const makeReq = (cookies: unknown): Request =>
      ({ cookies }) as unknown as Request;

    expect(extractRefreshTokenCookie(makeReq(undefined))).toBeUndefined();
    expect(extractRefreshTokenCookie(makeReq(null))).toBeUndefined();
    expect(extractRefreshTokenCookie(makeReq('raw'))).toBeUndefined();
    expect(extractRefreshTokenCookie(makeReq({}))).toBeUndefined();
    expect(
      extractRefreshTokenCookie(makeReq({ [REFRESH_TOKEN_COOKIE_NAME]: 123 })),
    ).toBeUndefined();
    expect(
      extractRefreshTokenCookie(
        makeReq({ [REFRESH_TOKEN_COOKIE_NAME]: ['a', 'b'] }),
      ),
    ).toBeUndefined();
    expect(
      extractRefreshTokenCookie(
        makeReq(Object.create({ [REFRESH_TOKEN_COOKIE_NAME]: 'inherited' })),
      ),
    ).toBeUndefined();
    expect(
      extractRefreshTokenCookie(
        makeReq({ [REFRESH_TOKEN_COOKIE_NAME]: 'valid-token' }),
      ),
    ).toBe('valid-token');
  });
});

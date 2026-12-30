import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import {
  type APIRequestContext,
  type APIResponse,
  expect,
  test,
} from '@playwright/test';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';

const ALLOWED_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const DISALLOWED_ORIGIN = 'https://evil.example';
const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/auth';
const DEFAULT_PASSWORD = 'BezpieczneHaslo123';

interface ParsedCookie {
  value: string;
  attrMap: Map<string, string | true>;
}

interface AuthResponsePayload {
  user: {
    id: string;
    email: string;
    createdAt: string;
  };
  accessToken: string;
}

function parseRefreshCookie(response: APIResponse): ParsedCookie | null {
  const header = response
    .headersArray()
    .find(
      (entry) =>
        entry.name.toLowerCase() === 'set-cookie' &&
        entry.value.startsWith(`${REFRESH_COOKIE_NAME}=`),
    );

  if (!header) {
    return null;
  }

  const parts = header.value.split(';').map((part) => part.trim());
  const firstPart = parts[0] ?? '';
  const eqIndex = firstPart.indexOf('=');
  const value = eqIndex >= 0 ? firstPart.slice(eqIndex + 1) : '';
  const attrMap = new Map<string, string | true>();

  for (const attr of parts.slice(1)) {
    const idx = attr.indexOf('=');
    if (idx === -1) {
      attrMap.set(attr.toLowerCase(), true);
    } else {
      attrMap.set(attr.slice(0, idx).toLowerCase(), attr.slice(idx + 1));
    }
  }

  return { value, attrMap };
}

function expectSetRefreshCookie(response: APIResponse): ParsedCookie {
  const parsed = parseRefreshCookie(response);
  expect(parsed).not.toBeNull();
  const cookie = parsed as ParsedCookie;

  expect(cookie.value.length).toBeGreaterThan(20);
  expect(cookie.attrMap.get('httponly')).toBe(true);
  expect(cookie.attrMap.get('samesite')?.toString().toLowerCase()).toBe(
    'strict',
  );
  expect(cookie.attrMap.get('path')).toBe(REFRESH_COOKIE_PATH);
  expect(Number(cookie.attrMap.get('max-age'))).toBeGreaterThan(0);

  return cookie;
}

function expectClearedRefreshCookie(response: APIResponse): void {
  const parsed = parseRefreshCookie(response);
  expect(parsed).not.toBeNull();
  const cookie = parsed as ParsedCookie;

  expect(cookie.value).toBe('');
  expect(cookie.attrMap.get('httponly')).toBe(true);
  expect(cookie.attrMap.get('samesite')?.toString().toLowerCase()).toBe(
    'strict',
  );
  expect(cookie.attrMap.get('path')).toBe(REFRESH_COOKIE_PATH);

  const expires = cookie.attrMap.get('expires');
  const maxAge = cookie.attrMap.get('max-age');
  const isExpired =
    (typeof expires === 'string' && Date.parse(expires) <= Date.now()) ||
    (typeof maxAge === 'string' && Number(maxAge) <= 0);
  expect(isExpired).toBe(true);
}

function expectSafeAuthJson(
  body: unknown,
  expectedEmail: string,
): AuthResponsePayload {
  const record = body as Record<string, unknown>;
  expect(Object.keys(record).sort()).toEqual(['accessToken', 'user']);
  expect(record).not.toHaveProperty('refreshToken');

  const user = record.user as Record<string, unknown>;
  expect(Object.keys(user).sort()).toEqual(['createdAt', 'email', 'id']);
  expect(user).not.toHaveProperty('passwordHash');
  expect(user.email).toBe(expectedEmail);

  return body as AuthResponsePayload;
}

async function cleanupTestUser(email: string): Promise<void> {
  if (!process.env.DATABASE_URL) {
    loadEnv({ path: resolve(process.cwd(), '.env') });
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return;
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('DELETE FROM "users" WHERE "email" = $1', [email]);
  } finally {
    await client.end();
  }
}

test.describe('Auth endpoint smoke tests (APIRequestContext)', () => {
  test('completes full HttpOnly cookie lifecycle with rotation, reuse detection, and logout', async ({
    playwright,
    baseURL,
  }) => {
    const email = `e2e-auth-${randomUUID()}@example.local`;
    const newCleanContext = async (): Promise<APIRequestContext> =>
      playwright.request.newContext({ baseURL });

    const ctx = await newCleanContext();
    try {
      // 1. Register
      const regRes = await ctx.post('/api/auth/register', {
        data: { email, password: DEFAULT_PASSWORD },
      });
      expect(regRes.status()).toBe(201);
      const regBody = expectSafeAuthJson(await regRes.json(), email);
      const session1Cookie = expectSetRefreshCookie(regRes);

      // 2. GET /api/auth/me with access token
      const meRes = await ctx.get('/api/auth/me', {
        headers: { Authorization: `Bearer ${regBody.accessToken}` },
      });
      expect(meRes.status()).toBe(200);
      const meBody = (await meRes.json()) as Record<string, unknown>;
      expect(Object.keys(meBody).sort()).toEqual(['createdAt', 'email', 'id']);
      expect(meBody).toEqual(regBody.user);

      // 3. Login second session (isolated context so cookie jars don't clash)
      const ctx2 = await newCleanContext();
      let session2CookieValue: string;
      try {
        const loginRes = await ctx2.post('/api/auth/login', {
          data: { email, password: DEFAULT_PASSWORD },
        });
        expect(loginRes.status()).toBe(200);
        const loginBody = expectSafeAuthJson(await loginRes.json(), email);
        expect(loginBody.user.id).toBe(regBody.user.id);
        const session2Cookie = expectSetRefreshCookie(loginRes);
        expect(session2Cookie.value).not.toBe(session1Cookie.value);
        session2CookieValue = session2Cookie.value;
      } finally {
        await ctx2.dispose();
      }

      // 4. Refresh session 1 (rotation) using clean context with explicit Cookie header
      const refreshCtx = await newCleanContext();
      let rotatedCookieValue: string;
      try {
        const refreshRes = await refreshCtx.post('/api/auth/refresh', {
          headers: {
            Cookie: `${REFRESH_COOKIE_NAME}=${session1Cookie.value}`,
          },
        });
        expect(refreshRes.status()).toBe(200);
        expectSafeAuthJson(await refreshRes.json(), email);
        const rotatedCookie = expectSetRefreshCookie(refreshRes);
        expect(rotatedCookie.value).not.toBe(session1Cookie.value);
        rotatedCookieValue = rotatedCookie.value;
      } finally {
        await refreshCtx.dispose();
      }

      // 5. Reuse detection with old rotated token -> 401 + clear cookie + revoke all sessions
      for (const token of [
        session1Cookie.value,
        rotatedCookieValue,
        session2CookieValue,
      ]) {
        const reuseCtx = await newCleanContext();
        try {
          const res = await reuseCtx.post('/api/auth/refresh', {
            headers: { Cookie: `${REFRESH_COOKIE_NAME}=${token}` },
          });
          expect(res.status()).toBe(401);
          expectClearedRefreshCookie(res);
        } finally {
          await reuseCtx.dispose();
        }
      }

      // 6. Login again and logout -> 204 + clear cookie
      const ctx3 = await newCleanContext();
      let session3CookieValue: string;
      try {
        const loginAgainRes = await ctx3.post('/api/auth/login', {
          data: { email, password: DEFAULT_PASSWORD },
        });
        expect(loginAgainRes.status()).toBe(200);
        expectSafeAuthJson(await loginAgainRes.json(), email);
        session3CookieValue = expectSetRefreshCookie(loginAgainRes).value;

        const logoutRes = await ctx3.post('/api/auth/logout', {
          headers: { Cookie: `${REFRESH_COOKIE_NAME}=${session3CookieValue}` },
        });
        expect(logoutRes.status()).toBe(204);
        expectClearedRefreshCookie(logoutRes);
      } finally {
        await ctx3.dispose();
      }

      // 7. Refresh after logout -> 401 + clear cookie; /me without token -> 401
      const afterLogoutCtx = await newCleanContext();
      try {
        const refreshAfterLogout = await afterLogoutCtx.post(
          '/api/auth/refresh',
          {
            headers: {
              Cookie: `${REFRESH_COOKIE_NAME}=${session3CookieValue}`,
            },
          },
        );
        expect(refreshAfterLogout.status()).toBe(401);
        expectClearedRefreshCookie(refreshAfterLogout);

        const unauthMe = await afterLogoutCtx.get('/api/auth/me');
        expect(unauthMe.status()).toBe(401);
      } finally {
        await afterLogoutCtx.dispose();
      }
    } finally {
      await ctx.dispose();
      await cleanupTestUser(email);
    }
  });

  test('enforces CORS credentials with exact allowed origin and blocks disallowed origin', async ({
    request,
  }) => {
    const preflightAllowed = await request.fetch('/api/auth/refresh', {
      method: 'OPTIONS',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect([200, 204]).toContain(preflightAllowed.status());
    expect(preflightAllowed.headers()['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(preflightAllowed.headers()['access-control-allow-origin']).not.toBe(
      '*',
    );
    expect(preflightAllowed.headers()['access-control-allow-credentials']).toBe(
      'true',
    );

    const postAllowed = await request.post('/api/auth/refresh', {
      headers: { Origin: ALLOWED_ORIGIN },
    });
    expect(postAllowed.status()).toBe(401);
    expect(postAllowed.headers()['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(postAllowed.headers()['access-control-allow-credentials']).toBe(
      'true',
    );

    const postDisallowed = await request.post('/api/auth/refresh', {
      headers: { Origin: DISALLOWED_ORIGIN },
    });
    expect(postDisallowed.status()).toBe(401);
    expect(
      postDisallowed.headers()['access-control-allow-origin'],
    ).toBeUndefined();
  });

  test('keeps GET /api/health and GET /api/health/ready public alongside protected /api/auth/me', async ({
    request,
  }) => {
    const meRes = await request.get('/api/auth/me');
    expect(meRes.status()).toBe(401);

    const healthRes = await request.get('/api/health');
    expect(healthRes.status()).toBe(200);

    const readyRes = await request.get('/api/health/ready');
    expect(readyRes.status()).toBe(200);
    const readyBody = (await readyRes.json()) as {
      status: string;
      database: string;
    };
    expect(readyBody.status).toBe('ok');
    expect(readyBody.database).toBe('up');
  });
});

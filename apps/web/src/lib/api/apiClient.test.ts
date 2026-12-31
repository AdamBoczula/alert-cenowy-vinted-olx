import type { AuthResponse } from '@alert-cenowy/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  createApiClient,
  isAuthEndpoint,
  type AuthSessionBridge,
} from './apiClient';
import { ApiError, SessionStaleError } from './apiError';

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createBridge(initialToken: string | null = null) {
  let token = initialToken;
  const onSessionRefreshed = vi.fn((session: AuthResponse) => {
    token = session.accessToken;
  });
  const onSessionExpired = vi.fn(() => {
    token = null;
  });

  const bridge: AuthSessionBridge = {
    getAccessToken: () => token,
    onSessionRefreshed,
    onSessionExpired,
  };

  return {
    bridge,
    onSessionRefreshed,
    onSessionExpired,
    setToken: (next: string | null) => {
      token = next;
    },
  };
}

function createSession(accessToken: string, id = 'user-1'): AuthResponse {
  return {
    user: {
      id,
      email: 'jan@example.com',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    accessToken,
  };
}

describe('isAuthEndpoint', () => {
  it('detects all excluded auth endpoints with or without /api prefix, query, and hash', () => {
    expect(isAuthEndpoint('/api/auth/login')).toBe(true);
    expect(isAuthEndpoint('/auth/register?source=web')).toBe(true);
    expect(isAuthEndpoint('/api/auth/refresh#top')).toBe(true);
    expect(isAuthEndpoint('/api/auth/logout/')).toBe(true);
    expect(
      isAuthEndpoint(
        'http://localhost:3000/api/auth/login?foo=1',
        'http://localhost:3000',
      ),
    ).toBe(true);
  });

  it('returns false for protected endpoints like /api/auth/me', () => {
    expect(isAuthEndpoint('/api/auth/me')).toBe(false);
    expect(isAuthEndpoint('/api/health')).toBe(false);
    expect(isAuthEndpoint('/api/watchers')).toBe(false);
  });
});

describe('createApiClient', () => {
  it('always sends credentials include and attaches Bearer token for protected requests', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ id: 'u-1' }, 200));

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge } = createBridge('token-abc');
    client.setAuthBridge(bridge);

    const result = await client.get<{ id: string }>('/api/auth/me');

    expect(result).toEqual({ id: 'u-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/me');
    expect(init?.credentials).toBe('include');
    expect(init?.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer token-abc',
    });
  });

  it('parses NestJS string, string[], non-JSON, and network errors into ApiError', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            statusCode: 409,
            message: 'Email is already registered',
            error: 'Conflict',
          },
          409,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            statusCode: 400,
            message: [
              'email must be an email',
              'password must be longer than or equal to 8 characters',
            ],
            error: 'Bad Request',
          },
          400,
        ),
      )
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const client = createApiClient({ fetchImpl: fetchMock });

    await expect(client.post('/api/auth/register', {})).rejects.toMatchObject({
      name: 'ApiError',
      statusCode: 409,
      messages: ['Email is already registered'],
      error: 'Conflict',
    });

    await expect(client.post('/api/auth/register', {})).rejects.toMatchObject({
      name: 'ApiError',
      statusCode: 400,
      messages: [
        'email must be an email',
        'password must be longer than or equal to 8 characters',
      ],
    });

    await expect(client.get('/api/health')).rejects.toMatchObject({
      name: 'ApiError',
      statusCode: 502,
      isNetworkError: false,
    });

    try {
      await client.get('/api/health');
      expect.unreachable('Expected network error');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).isNetworkError).toBe(true);
      expect((error as ApiError).statusCode).toBe(0);
    }
  });

  it('performs single-flight refresh on parallel 401 responses and retries each once', async () => {
    const refreshed = createSession('token-new');

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = getRequestUrl(input);
        const authHeader = (init?.headers as Record<string, string>)
          ?.Authorization;

        if (url === '/api/auth/refresh') {
          return new Promise<Response>((resolve) => {
            setTimeout(() => resolve(jsonResponse(refreshed, 200)), 10);
          });
        }

        if (authHeader === 'Bearer token-new') {
          return Promise.resolve(jsonResponse({ ok: true, url }, 200));
        }

        return Promise.resolve(
          jsonResponse({ statusCode: 401, message: 'Unauthorized' }, 401),
        );
      });

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge, onSessionRefreshed } = createBridge('token-expired');
    client.setAuthBridge(bridge);

    const [resA, resB] = await Promise.all([
      client.get<{ ok: boolean; url: string }>('/api/auth/me'),
      client.get<{ ok: boolean; url: string }>('/api/watchers'),
    ]);

    expect(resA).toEqual({ ok: true, url: '/api/auth/me' });
    expect(resB).toEqual({ ok: true, url: '/api/watchers' });

    const refreshCalls = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/auth/refresh',
    );
    expect(refreshCalls).toHaveLength(1);
    expect(onSessionRefreshed).toHaveBeenCalledTimes(1);
    expect(onSessionRefreshed).toHaveBeenCalledWith(refreshed);
  });

  it('retries directly with newer token without calling refresh if token changed in flight', async () => {
    const { bridge, setToken } = createBridge('token-old');

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((_input, init) => {
        const authHeader = (init?.headers as Record<string, string>)
          ?.Authorization;

        if (authHeader === 'Bearer token-old') {
          setToken('token-already-fresh');
          return Promise.resolve(
            jsonResponse({ statusCode: 401, message: 'Unauthorized' }, 401),
          );
        }

        return Promise.resolve(jsonResponse({ ok: true }, 200));
      });

    const client = createApiClient({ fetchImpl: fetchMock });
    client.setAuthBridge(bridge);

    const result = await client.get<{ ok: boolean }>('/api/auth/me');

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.some(([url]) => url === '/api/auth/refresh'),
    ).toBe(false);
  });

  it.each([
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/refresh',
    '/api/auth/logout',
  ])('does not trigger refresh for excluded auth endpoint %s', async (path) => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse({ statusCode: 401, message: 'Invalid credentials' }, 401),
      );

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge, onSessionExpired } = createBridge('token-1');
    client.setAuthBridge(bridge);

    await expect(client.post(path, {})).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not loop when retried request still returns 401', async () => {
    const refreshed = createSession('token-new');
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      if (getRequestUrl(input) === '/api/auth/refresh') {
        return Promise.resolve(jsonResponse(refreshed, 200));
      }
      return Promise.resolve(
        jsonResponse({ statusCode: 401, message: 'Still unauthorized' }, 401),
      );
    });

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge } = createBridge('token-old');
    client.setAuthBridge(bridge);

    await expect(client.get('/api/auth/me')).rejects.toMatchObject({
      statusCode: 401,
      messages: ['Still unauthorized'],
    });

    const refreshCalls = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/auth/refresh',
    );
    expect(refreshCalls).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('calls onSessionExpired when refresh fails on protected request', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 401, message: 'Expired' }, 401),
      )
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 401, message: 'Refresh revoked' }, 401),
      );

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge, onSessionExpired } = createBridge('token-old');
    client.setAuthBridge(bridge);

    await expect(client.get('/api/auth/me')).rejects.toMatchObject({
      statusCode: 401,
      messages: ['Refresh revoked'],
    });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('rejects stale refresh result if advanceSessionEpoch is called during refresh', async () => {
    let resolveRefresh!: (response: Response) => void;
    const refreshPending = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      if (getRequestUrl(input) === '/api/auth/refresh') {
        return refreshPending;
      }
      return Promise.resolve(
        jsonResponse({ statusCode: 401, message: 'Expired' }, 401),
      );
    });

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge, onSessionRefreshed, onSessionExpired } =
      createBridge('token-old');
    client.setAuthBridge(bridge);

    const pendingRequest = client.get('/api/auth/me');

    await vi.waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => url === '/api/auth/refresh'),
      ).toBe(true);
    });

    client.advanceSessionEpoch();
    resolveRefresh(jsonResponse(createSession('token-stale'), 200));

    await expect(pendingRequest).rejects.toBeInstanceOf(SessionStaleError);
    expect(onSessionRefreshed).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not retry User A 401 request with User B token after epoch change (multi-tenant isolation)', async () => {
    const { bridge, setToken, onSessionRefreshed, onSessionExpired } =
      createBridge('token-user-a');

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(() => {
      // Simulate logout + login as User B occurring before User A's 401 response is handled.
      client.advanceSessionEpoch();
      setToken('token-user-b');
      return Promise.resolve(
        jsonResponse({ statusCode: 401, message: 'Unauthorized' }, 401),
      );
    });

    const client = createApiClient({ fetchImpl: fetchMock });
    client.setAuthBridge(bridge);

    await expect(client.get('/api/auth/me')).rejects.toBeInstanceOf(
      SessionStaleError,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      fetchMock.mock.calls.some(([url]) => url === '/api/auth/refresh'),
    ).toBe(false);
    expect(onSessionRefreshed).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('rejects malformed 200 OK refresh payload without calling onSessionRefreshed', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 401, message: 'Expired' }, 401),
      )
      .mockResolvedValueOnce(
        new Response('<html>proxy error</html>', { status: 200 }),
      );

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge, onSessionRefreshed, onSessionExpired } =
      createBridge('token-old');
    client.setAuthBridge(bridge);

    await expect(client.get('/api/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(onSessionRefreshed).not.toHaveBeenCalled();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('preserves raw payload on 503 for ReadinessResponse handling', async () => {
    const readinessBody = {
      status: 'error',
      service: 'alert-cenowy-api',
      timestamp: '2026-01-01T10:00:00.000Z',
      database: 'down',
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(readinessBody, 503));

    const client = createApiClient({ fetchImpl: fetchMock });

    try {
      await client.get('/api/health/ready', { skipAuth: true });
      expect.unreachable('Expected 503 ApiError');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).statusCode).toBe(503);
      expect((error as ApiError).data).toEqual(readinessBody);
    }
  });

  it('sends PATCH requests with JSON body, Bearer token, and supports single-flight refresh on 401', async () => {
    const refreshed = createSession('token-new');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = getRequestUrl(input);
        const authHeader = (init?.headers as Record<string, string>)
          ?.Authorization;

        if (url === '/api/auth/refresh') {
          return Promise.resolve(jsonResponse(refreshed, 200));
        }
        if (authHeader === 'Bearer token-new') {
          return Promise.resolve(
            jsonResponse({ id: 'w-1', isActive: false }, 200),
          );
        }
        return Promise.resolve(
          jsonResponse({ statusCode: 401, message: 'Expired' }, 401),
        );
      });

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge } = createBridge('token-old');
    client.setAuthBridge(bridge);

    const result = await client.patch<{ id: string; isActive: boolean }>(
      '/api/watchers/w-1',
      { isActive: false },
    );

    expect(result).toEqual({ id: 'w-1', isActive: false });
    const patchCalls = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/watchers/w-1',
    );
    expect(patchCalls).toHaveLength(2);
    expect(patchCalls[0][1]?.method).toBe('PATCH');
    expect(patchCalls[0][1]?.body).toBe(JSON.stringify({ isActive: false }));
    expect(patchCalls[1][1]?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-new',
    });
  });

  it('sends DELETE requests, returns undefined for 204 No Content, and attaches Bearer token', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const client = createApiClient({ fetchImpl: fetchMock });
    const { bridge } = createBridge('token-delete');
    client.setAuthBridge(bridge);

    const result = await client.delete<void>('/api/watchers/w-42');

    expect(result).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/watchers/w-42');
    expect(init?.method).toBe('DELETE');
    expect(init?.credentials).toBe('include');
    expect(init?.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer token-delete',
    });
  });
});

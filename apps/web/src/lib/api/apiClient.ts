import type { AuthResponse } from '@alert-cenowy/shared';
import { i18n } from '../../i18n';
import {
  ApiError,
  SessionStaleError,
  createNetworkError,
  parseApiErrorResponse,
} from './apiError';

const AUTH_EXCLUDED_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

export interface AuthSessionBridge {
  getAccessToken: () => string | null;
  onSessionRefreshed: (session: AuthResponse) => void;
  onSessionExpired: () => void;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipAuth?: boolean;
}

export interface RefreshSessionOptions {
  notifyOnFailure?: boolean;
}

export interface ApiClientConfig {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface ApiClient {
  setAuthBridge: (bridge: AuthSessionBridge | null) => void;
  advanceSessionEpoch: () => void;
  refreshSession: (options?: RefreshSessionOptions) => Promise<AuthResponse>;
  request: <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
  get: <T>(
    path: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
  delete: <T>(
    path: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => Promise<T>;
}

function normalizeBaseUrl(rawBaseUrl: string): string {
  return rawBaseUrl.trim().replace(/\/+$/, '');
}

export function isAuthEndpoint(path: string, baseUrl = ''): boolean {
  let candidate = path.trim();
  const normalizedBase = normalizeBaseUrl(baseUrl);

  if (normalizedBase && candidate.startsWith(normalizedBase)) {
    candidate = candidate.slice(normalizedBase.length);
  }

  let pathname = candidate;
  try {
    pathname = new URL(candidate, 'http://localhost').pathname;
  } catch {
    pathname = candidate.split(/[?#]/, 1)[0] ?? candidate;
  }

  const trimmedPath = pathname.replace(/\/+$/, '');
  const withoutApiPrefix = trimmedPath.startsWith('/api/')
    ? trimmedPath.slice(4)
    : trimmedPath === '/api'
      ? ''
      : trimmedPath;

  return AUTH_EXCLUDED_PATHS.has(withoutApiPrefix);
}

function isAuthResponse(value: unknown): value is AuthResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.accessToken !== 'string' ||
    candidate.accessToken.trim().length === 0
  ) {
    return false;
  }

  if (
    typeof candidate.user !== 'object' ||
    candidate.user === null ||
    Array.isArray(candidate.user)
  ) {
    return false;
  }

  const user = candidate.user as Record<string, unknown>;
  return (
    typeof user.id === 'string' &&
    user.id.trim().length > 0 &&
    typeof user.email === 'string' &&
    user.email.trim().length > 0 &&
    typeof user.createdAt === 'string'
  );
}

async function readResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const text = await response.text();
  if (!text.trim()) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function createApiClient(config: ApiClientConfig = {}): ApiClient {
  const baseUrl = normalizeBaseUrl(config.baseUrl ?? '');
  const fetchFn: typeof fetch =
    config.fetchImpl ?? ((input, init) => fetch(input, init));

  let authBridge: AuthSessionBridge | null = null;
  let refreshPromise: Promise<AuthResponse> | null = null;
  let sessionEpoch = 0;

  function buildUrl(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${baseUrl}${normalizedPath}`;
  }

  async function executeRequest<T>(
    path: string,
    options: ApiRequestOptions,
    hasRetried: boolean,
  ): Promise<T> {
    const method = options.method ?? 'GET';
    const skipAuth = options.skipAuth ?? false;
    const requestEpoch = sessionEpoch;
    const requestToken = skipAuth
      ? null
      : (authBridge?.getAccessToken() ?? null);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...options.headers,
    };

    if (requestToken) {
      headers.Authorization = `Bearer ${requestToken}`;
    }

    let serializedBody: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      response = await fetchFn(buildUrl(path), {
        method,
        credentials: 'include',
        headers,
        body: serializedBody,
        signal: options.signal,
      });
    } catch (error) {
      throw createNetworkError(error);
    }

    if (response.status === 401) {
      if (hasRetried || skipAuth || isAuthEndpoint(path, baseUrl)) {
        const errorBody = await readResponseBody(response);
        throw parseApiErrorResponse(response.status, errorBody);
      }

      if (requestEpoch !== sessionEpoch) {
        throw new SessionStaleError();
      }

      const latestToken = authBridge?.getAccessToken() ?? null;
      if (
        latestToken !== null &&
        requestToken !== null &&
        latestToken !== requestToken
      ) {
        return executeRequest<T>(path, options, true);
      }

      await refreshSession({ notifyOnFailure: true });

      if (requestEpoch !== sessionEpoch) {
        throw new SessionStaleError();
      }

      return executeRequest<T>(path, options, true);
    }

    const body = await readResponseBody(response);

    if (!response.ok) {
      throw parseApiErrorResponse(response.status, body);
    }

    return body as T;
  }

  function refreshSession(
    options: RefreshSessionOptions = {},
  ): Promise<AuthResponse> {
    const notifyOnFailure = options.notifyOnFailure ?? true;

    if (refreshPromise) {
      return refreshPromise;
    }

    const capturedEpoch = sessionEpoch;
    const currentPromise: Promise<AuthResponse> = (async () => {
      let response: Response;
      try {
        response = await fetchFn(buildUrl('/api/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
          },
        });
      } catch (error) {
        const networkError = createNetworkError(error);
        if (capturedEpoch === sessionEpoch && notifyOnFailure) {
          authBridge?.onSessionExpired();
        }
        throw networkError;
      }

      const body = await readResponseBody(response);

      if (!response.ok) {
        const apiError = parseApiErrorResponse(response.status, body);
        if (capturedEpoch === sessionEpoch && notifyOnFailure) {
          authBridge?.onSessionExpired();
        }
        throw apiError;
      }

      if (capturedEpoch !== sessionEpoch) {
        throw new SessionStaleError();
      }

      if (!isAuthResponse(body)) {
        const invalidError = new ApiError({
          statusCode: response.status,
          messages: [i18n.t('errors.invalidRefreshResponse')],
          data: body,
        });
        if (capturedEpoch === sessionEpoch && notifyOnFailure) {
          authBridge?.onSessionExpired();
        }
        throw invalidError;
      }

      authBridge?.onSessionRefreshed(body);
      return body;
    })().finally(() => {
      if (refreshPromise === currentPromise) {
        refreshPromise = null;
      }
    });

    refreshPromise = currentPromise;
    return currentPromise;
  }

  return {
    setAuthBridge(bridge) {
      authBridge = bridge;
    },
    advanceSessionEpoch() {
      sessionEpoch += 1;
      refreshPromise = null;
    },
    refreshSession,
    request<T>(path: string, options: ApiRequestOptions = {}) {
      return executeRequest<T>(path, options, false);
    },
    get<T>(
      path: string,
      options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
    ) {
      return executeRequest<T>(path, { ...options, method: 'GET' }, false);
    },
    post<T>(
      path: string,
      body?: unknown,
      options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
    ) {
      return executeRequest<T>(
        path,
        { ...options, method: 'POST', body },
        false,
      );
    },
    patch<T>(
      path: string,
      body?: unknown,
      options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
    ) {
      return executeRequest<T>(
        path,
        { ...options, method: 'PATCH', body },
        false,
      );
    },
    delete<T>(
      path: string,
      options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
    ) {
      return executeRequest<T>(path, { ...options, method: 'DELETE' }, false);
    },
  };
}

export const apiClient = createApiClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
});

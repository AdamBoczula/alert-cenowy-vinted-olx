import type { AuthResponse } from '@alert-cenowy/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../app/queryClient';
import { createApiClient } from '../../lib/api/apiClient';
import { AuthProvider } from './AuthProvider';
import { useAuth } from './useAuth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSession(id: string, email: string, token: string): AuthResponse {
  return {
    user: { id, email, createdAt: '2026-01-01T10:00:00.000Z' },
    accessToken: token,
  };
}

function AuthConsumer() {
  const { status, user, bootstrapWarning, login, logout } = useAuth();
  return (
    <div>
      <div data-testid="status">{status}</div>
      <div data-testid="user-email">{user?.email ?? 'none'}</div>
      <div data-testid="warning">{String(bootstrapWarning)}</div>
      <button
        type="button"
        onClick={() => {
          void login({ email: 'second@example.com', password: 'password123' });
        }}
      >
        Login Second
      </button>
      <button
        type="button"
        onClick={() => {
          void logout();
        }}
      >
        Logout
      </button>
    </div>
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('restores session on bootstrap 200 without storing tokens in web storage or document.cookie', async () => {
    const session = makeSession('u-1', 'jan@example.com', 'jwt-secret-123');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(session, 200));

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={client}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });

    expect(screen.getByTestId('user-email')).toHaveTextContent(
      'jan@example.com',
    );
    expect(screen.getByTestId('warning')).toHaveTextContent('false');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });

  it('sets unauthenticated without warning when bootstrap returns 401', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 401, message: 'Unauthorized' }, 401),
      );

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={client}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
    expect(screen.getByTestId('warning')).toHaveTextContent('false');
  });

  it('sets unauthenticated with bootstrapWarning on network error or 500', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 500, message: 'Server error' }, 500),
      );

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={client}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
    expect(screen.getByTestId('warning')).toHaveTextContent('true');

    const networkFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Offline'));
    const offlineClient = createApiClient({ fetchImpl: networkFetch });

    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <AuthProvider client={offlineClient}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const statuses = container.querySelectorAll('[data-testid="status"]');
      expect(statuses[0]).toHaveTextContent('unauthenticated');
    });
    expect(
      container.querySelectorAll('[data-testid="warning"]')[0],
    ).toHaveTextContent('true');
  });

  it('sends exactly one refresh request under React StrictMode double mount', async () => {
    const session = makeSession('u-1', 'jan@example.com', 'jwt-1');
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => resolve(jsonResponse(session, 200)), 15);
        }),
    );

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();

    render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <AuthProvider client={client}>
            <AuthConsumer />
          </AuthProvider>
        </QueryClientProvider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });

    const refreshCalls = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/auth/refresh',
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it('clears session and QueryClient cache on fail-safe logout even when server fails', async () => {
    const session = makeSession('u-1', 'jan@example.com', 'jwt-1');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(session, 200))
      .mockRejectedValueOnce(new TypeError('Network down'));

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();
    queryClient.setQueryData(['auth', 'me'], session.user);

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={client}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });

    act(() => {
      screen.getByRole('button', { name: 'Logout' }).click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
    expect(queryClient.getQueryData(['auth', 'me'])).toBeUndefined();
    expect(screen.getByTestId('user-email')).toHaveTextContent('none');
  });

  it('clears QueryClient cache when switching to a different user id', async () => {
    const userA = makeSession('user-a', 'a@example.com', 'token-a');
    const userB = makeSession('user-b', 'second@example.com', 'token-b');

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(userA, 200))
      .mockResolvedValueOnce(jsonResponse(userB, 200));

    const client = createApiClient({ fetchImpl: fetchMock });
    const queryClient = createQueryClient();
    queryClient.setQueryData(['auth', 'me'], userA.user);

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider client={client}>
          <AuthConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent(
        'a@example.com',
      );
    });

    act(() => {
      screen.getByRole('button', { name: 'Login Second' }).click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent(
        'second@example.com',
      );
    });
    expect(queryClient.getQueryData(['auth', 'me'])).toBeUndefined();
  });
});

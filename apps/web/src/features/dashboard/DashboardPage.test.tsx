import type { AuthUser, HealthResponse } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../app/queryClient';
import { ApiError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import * as authApi from '../auth/authApi';
import * as healthApi from '../health/healthApi';
import * as watchersApi from '../watchers/watchersApi';
import { DashboardPage } from './DashboardPage';

vi.mock('../auth/authApi', () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock('../watchers/watchersApi', () => ({
  listWatchers: vi.fn(),
  createWatcher: vi.fn(),
  updateWatcher: vi.fn(),
  deleteWatcher: vi.fn(),
}));

vi.mock('../health/healthApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../health/healthApi')>();
  return {
    ...actual,
    getHealth: vi.fn(),
    getReadiness: vi.fn(),
  };
});

const userA: AuthUser = {
  id: 'user-a',
  email: 'user-a@example.com',
  createdAt: '2026-02-10T12:00:00.000Z',
};

const userB: AuthUser = {
  id: 'user-b',
  email: 'user-b@example.com',
  createdAt: '2026-03-20T12:00:00.000Z',
};

const healthOk: HealthResponse = {
  status: 'ok',
  service: 'alert-cenowy-api',
  timestamp: '2026-05-15T10:30:00.000Z',
  uptimeSeconds: 60,
};

function renderDashboard(
  authOverrides = {},
  queryClient = createQueryClient(),
) {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/login" element={<div>Login Screen</div>} />
    </Routes>,
    {
      route: '/',
      queryClient,
      auth: {
        status: 'authenticated',
        user: userA,
        accessToken: 'super-secret-jwt-token',
        ...authOverrides,
      },
    },
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.mocked(authApi.getCurrentUser).mockReset();
    vi.mocked(watchersApi.listWatchers).mockReset();
    vi.mocked(watchersApi.listWatchers).mockResolvedValue([]);
    vi.mocked(healthApi.getHealth).mockResolvedValue(healthOk);
    vi.mocked(healthApi.getReadiness).mockResolvedValue({
      state: 'ok',
      data: {
        status: 'ok',
        service: 'alert-cenowy-api',
        timestamp: '2026-05-15T10:30:00.000Z',
        database: 'up',
      },
    });
  });

  it('displays profile from GET /api/auth/me without exposing tokens, alongside health card and watchers module', async () => {
    vi.mocked(authApi.getCurrentUser).mockResolvedValue(userA);

    const { container } = renderDashboard();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Panel użytkownika' }),
    ).toBeInTheDocument();

    expect((await screen.findAllByText(userA.email)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/lutego 2026/i)).toBeInTheDocument();
    expect(await screen.findByText('OK — system sprawny')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Twoje alerty' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Nie masz jeszcze żadnych alertów'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Etap 5 — wkrótce/i)).not.toBeInTheDocument();

    expect(container.textContent).not.toContain('super-secret-jwt-token');
    expect(container.textContent).not.toContain('passwordHash');
  });

  it('handles profile load error and retries on button click', async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getCurrentUser)
      .mockRejectedValueOnce(
        new ApiError({ statusCode: 500, messages: ['Internal error'] }),
      )
      .mockResolvedValueOnce(userA);

    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );

    await user.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));

    await waitFor(() => {
      expect(authApi.getCurrentUser).toHaveBeenCalledTimes(2);
    });
    expect(screen.getAllByText(userA.email).length).toBeGreaterThan(0);
  });

  it('calls logout and navigates to /login when clicking Wyloguj', async () => {
    const user = userEvent.setup();
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    vi.mocked(authApi.getCurrentUser).mockResolvedValue(userA);

    renderDashboard({ logout: logoutMock });

    await user.click(screen.getByRole('button', { name: 'Wyloguj' }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Login Screen')).toBeInTheDocument();
  });

  it('shows only User B data after clearing query cache on account switch', async () => {
    const sharedQueryClient = createQueryClient();
    vi.mocked(authApi.getCurrentUser).mockResolvedValueOnce(userA);

    const { unmount } = renderDashboard({ user: userA }, sharedQueryClient);
    expect(await screen.findByText(/lutego 2026/i)).toBeInTheDocument();
    expect(screen.getAllByText(userA.email).length).toBeGreaterThan(0);
    unmount();

    // Simulate AuthContext clearing QueryClient cache on logout / user.id change.
    sharedQueryClient.clear();
    vi.mocked(authApi.getCurrentUser).mockResolvedValueOnce(userB);

    renderDashboard({ user: userB }, sharedQueryClient);
    expect(await screen.findByText(/marca 2026/i)).toBeInTheDocument();
    expect(screen.getAllByText(userB.email).length).toBeGreaterThan(0);
    expect(screen.queryByText(userA.email)).not.toBeInTheDocument();
  });
});

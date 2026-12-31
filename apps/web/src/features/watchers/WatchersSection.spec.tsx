import type { AuthUser, Watcher } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import { WatchersSection } from './WatchersSection';
import * as watchersApi from './watchersApi';

vi.mock('./watchersApi', () => ({
  listWatchers: vi.fn(),
  getWatcher: vi.fn(),
  createWatcher: vi.fn(),
  updateWatcher: vi.fn(),
  deleteWatcher: vi.fn(),
}));

const testUser: AuthUser = {
  id: 'user-a',
  email: 'user-a@example.com',
  createdAt: '2026-01-01T10:00:00.000Z',
};

const sampleOlxWatcher: Watcher = {
  id: 'w-1',
  name: 'iPhone 13',
  platform: 'OLX',
  query: 'iphone 13',
  searchUrl: null,
  minPrice: 1200,
  maxPrice: 2200,
  aiRequirements: null,
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

function renderSection() {
  return renderWithProviders(<WatchersSection />, {
    auth: {
      status: 'authenticated',
      user: testUser,
      accessToken: 'token-a',
    },
  });
}

describe('WatchersSection', () => {
  beforeEach(() => {
    vi.mocked(watchersApi.listWatchers).mockReset();
    vi.mocked(watchersApi.getWatcher).mockReset();
    vi.mocked(watchersApi.createWatcher).mockReset();
    vi.mocked(watchersApi.updateWatcher).mockReset();
    vi.mocked(watchersApi.deleteWatcher).mockReset();
  });

  it('shows loading state and then empty state without placeholder text', async () => {
    let resolveList!: (data: Watcher[]) => void;
    vi.mocked(watchersApi.listWatchers).mockReturnValueOnce(
      new Promise<Watcher[]>((resolve) => {
        resolveList = resolve;
      }),
    );

    renderSection();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Ładowanie Twoich alertów...',
    );

    resolveList([]);

    expect(
      await screen.findByText('Nie masz jeszcze żadnych alertów'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Dodaj pierwszy alert' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Etap 5 — wkrótce/i)).not.toBeInTheDocument();
  });

  it('filters list and displays filtered empty state with reset action', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.listWatchers)
      .mockResolvedValueOnce([sampleOlxWatcher])
      .mockResolvedValueOnce([]);

    renderSection();

    expect(await screen.findByText('iPhone 13')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Platforma'), 'VINTED');

    expect(
      await screen.findByText('Brak alertów pasujących do filtrów'),
    ).toBeInTheDocument();
    expect(watchersApi.listWatchers).toHaveBeenLastCalledWith(
      { platform: 'VINTED' },
      expect.any(AbortSignal),
    );

    const resetButtons = screen.getAllByRole('button', {
      name: 'Wyczyść filtry',
    });
    await user.click(resetButtons[0]);

    expect(await screen.findByText('iPhone 13')).toBeInTheDocument();
  });

  it('shows error state and retries fetching on button click', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.listWatchers)
      .mockRejectedValueOnce(
        new ApiError({ statusCode: 500, messages: ['DB down'] }),
      )
      .mockResolvedValueOnce([sampleOlxWatcher]);

    renderSection();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );

    await user.click(screen.getByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('iPhone 13')).toBeInTheDocument();
    expect(watchersApi.listWatchers).toHaveBeenCalledTimes(2);
  });

  it('toggles isActive status and shows feedback in role="status"', async () => {
    const user = userEvent.setup();
    const pausedWatcher: Watcher = { ...sampleOlxWatcher, isActive: false };

    vi.mocked(watchersApi.listWatchers)
      .mockResolvedValueOnce([sampleOlxWatcher])
      .mockResolvedValueOnce([pausedWatcher]);
    vi.mocked(watchersApi.updateWatcher).mockResolvedValueOnce(pausedWatcher);

    renderSection();

    const switchBtn = await screen.findByRole('switch', {
      name: 'Wstrzymaj alert iPhone 13',
    });
    await user.click(switchBtn);

    await waitFor(() => {
      expect(watchersApi.updateWatcher).toHaveBeenCalledWith('w-1', {
        isActive: false,
      });
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Alert „iPhone 13” został wstrzymany.',
    );
  });

  it('keeps server state and shows error alert when toggling fails', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.listWatchers).mockResolvedValueOnce([
      sampleOlxWatcher,
    ]);
    vi.mocked(watchersApi.updateWatcher).mockRejectedValueOnce(
      new ApiError({ statusCode: 500, messages: ['Server error'] }),
    );

    renderSection();

    const switchBtn = await screen.findByRole('switch', {
      name: 'Wstrzymaj alert iPhone 13',
    });
    await user.click(switchBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );
    expect(
      screen.getByRole('switch', { name: 'Wstrzymaj alert iPhone 13' }),
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('deletes a watcher after confirmation and shows feedback in role="status"', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.listWatchers)
      .mockResolvedValueOnce([sampleOlxWatcher])
      .mockResolvedValueOnce([]);
    vi.mocked(watchersApi.deleteWatcher).mockResolvedValueOnce(undefined);

    renderSection();

    expect(await screen.findByText('iPhone 13')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Usuń' }));
    expect(
      screen.getByRole('dialog', { name: 'Usuń alert' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Usuń alert' }));

    await waitFor(() => {
      expect(watchersApi.deleteWatcher).toHaveBeenCalledWith('w-1');
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Alert „iPhone 13” został usunięty.',
    );
    expect(
      await screen.findByText('Nie masz jeszcze żadnych alertów'),
    ).toBeInTheDocument();
  });

  it('keeps delete dialog open with role="alert" and preserves card when DELETE fails', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.listWatchers).mockResolvedValueOnce([
      sampleOlxWatcher,
    ]);
    vi.mocked(watchersApi.deleteWatcher).mockRejectedValueOnce(
      new ApiError({ statusCode: 500, messages: ['Delete failed'] }),
    );

    renderSection();

    expect(await screen.findByText('iPhone 13')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Usuń' }));
    expect(
      screen.getByRole('dialog', { name: 'Usuń alert' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Usuń alert' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );
    expect(
      screen.getByRole('dialog', { name: 'Usuń alert' }),
    ).toBeInTheDocument();
    expect(screen.getByText('iPhone 13')).toBeInTheDocument();
  });
});

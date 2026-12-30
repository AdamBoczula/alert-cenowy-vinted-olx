import type { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createNetworkError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import * as healthApi from './healthApi';
import { HealthStatusCard } from './HealthStatusCard';

vi.mock('./healthApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./healthApi')>();
  return {
    ...actual,
    getHealth: vi.fn(),
    getReadiness: vi.fn(),
  };
});

const okHealth: HealthResponse = {
  status: 'ok',
  service: 'alert-cenowy-api',
  timestamp: '2026-05-15T10:30:00.000Z',
  uptimeSeconds: 125,
};

const okReadiness: ReadinessResponse = {
  status: 'ok',
  service: 'alert-cenowy-api',
  timestamp: '2026-05-15T10:30:01.000Z',
  database: 'up',
};

const degradedReadiness: ReadinessResponse = {
  status: 'error',
  service: 'alert-cenowy-api',
  timestamp: '2026-05-15T10:30:02.000Z',
  database: 'down',
};

describe('HealthStatusCard', () => {
  beforeEach(() => {
    vi.mocked(healthApi.getHealth).mockReset();
    vi.mocked(healthApi.getReadiness).mockReset();
  });

  it('shows checking state while health requests are pending', () => {
    vi.mocked(healthApi.getHealth).mockReturnValue(new Promise(() => {}));
    vi.mocked(healthApi.getReadiness).mockReturnValue(new Promise(() => {}));

    renderWithProviders(<HealthStatusCard />);

    expect(
      screen.getByText('Trwa sprawdzanie dostępności API i bazy danych...'),
    ).toBeInTheDocument();
  });

  it('shows OK state with uptime and timestamp when both endpoints succeed', async () => {
    vi.mocked(healthApi.getHealth).mockResolvedValue(okHealth);
    vi.mocked(healthApi.getReadiness).mockResolvedValue({
      state: 'ok',
      data: okReadiness,
    });

    renderWithProviders(<HealthStatusCard />);

    expect(await screen.findByText('OK — system sprawny')).toBeInTheDocument();
    expect(screen.getByText('Działa (OK)')).toBeInTheDocument();
    expect(screen.getByText('Połączona (up)')).toBeInTheDocument();
    expect(screen.getByText('2 min 5 s')).toBeInTheDocument();
  });

  it('shows degraded state (API OK, DB down) on 503 readiness', async () => {
    vi.mocked(healthApi.getHealth).mockResolvedValue(okHealth);
    vi.mocked(healthApi.getReadiness).mockResolvedValue({
      state: 'degraded',
      data: degradedReadiness,
    });

    renderWithProviders(<HealthStatusCard />);

    expect(
      await screen.findByText('Zdegradowany (degraded)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'API działa, ale baza danych PostgreSQL jest niedostępna (degraded).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Działa (OK)')).toBeInTheDocument();
    expect(screen.getByText('Niedostępna (down)')).toBeInTheDocument();
  });

  it('shows offline state when /api/health fails', async () => {
    vi.mocked(healthApi.getHealth).mockRejectedValue(createNetworkError());
    vi.mocked(healthApi.getReadiness).mockRejectedValue(
      new ApiError({
        statusCode: 0,
        messages: ['offline'],
        isNetworkError: true,
      }),
    );

    renderWithProviders(<HealthStatusCard />);

    expect(
      await screen.findByText('Offline — brak połączenia'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Brak połączenia z API (offline). Pozostała część panelu pozostaje dostępna.',
      ),
    ).toBeInTheDocument();
  });

  it('transitions from degraded to ok when clicking refresh button', async () => {
    const user = userEvent.setup();

    vi.mocked(healthApi.getHealth).mockResolvedValue(okHealth);
    vi.mocked(healthApi.getReadiness)
      .mockResolvedValueOnce({ state: 'degraded', data: degradedReadiness })
      .mockResolvedValueOnce({ state: 'ok', data: okReadiness });

    renderWithProviders(<HealthStatusCard />);

    expect(
      await screen.findByText('Zdegradowany (degraded)'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Odśwież status' }));

    await waitFor(() => {
      expect(screen.getByText('OK — system sprawny')).toBeInTheDocument();
    });
    expect(healthApi.getHealth).toHaveBeenCalledTimes(2);
    expect(healthApi.getReadiness).toHaveBeenCalledTimes(2);
  });

  it('clears stale uptime and timestamp when transitioning from ok to offline', async () => {
    const user = userEvent.setup();

    vi.mocked(healthApi.getHealth)
      .mockResolvedValueOnce(okHealth)
      .mockRejectedValueOnce(createNetworkError());
    vi.mocked(healthApi.getReadiness)
      .mockResolvedValueOnce({ state: 'ok', data: okReadiness })
      .mockRejectedValueOnce(createNetworkError());

    renderWithProviders(<HealthStatusCard />);

    expect(await screen.findByText('OK — system sprawny')).toBeInTheDocument();
    expect(screen.getByText('2 min 5 s')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Odśwież status' }));

    expect(
      await screen.findByText('Offline — brak połączenia'),
    ).toBeInTheDocument();
    expect(screen.queryByText('2 min 5 s')).not.toBeInTheDocument();

    const uptimeTerm = screen.getByText('Czas działania API');
    const checkedTerm = screen.getByText('Ostatnie sprawdzenie');
    expect(uptimeTerm.nextElementSibling).toHaveTextContent('—');
    expect(checkedTerm.nextElementSibling).toHaveTextContent('—');
  });
});

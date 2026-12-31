import type { AuthUser, Watcher } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import { WatcherFormDialog } from './WatcherFormDialog';
import * as watchersApi from './watchersApi';

vi.mock('./watchersApi', () => ({
  listWatchers: vi.fn(),
  getWatcher: vi.fn(),
  createWatcher: vi.fn(),
  updateWatcher: vi.fn(),
  deleteWatcher: vi.fn(),
}));

const testUser: AuthUser = {
  id: 'user-1',
  email: 'jan@example.com',
  createdAt: '2026-01-01T10:00:00.000Z',
};

const existingQueryWatcher: Watcher = {
  id: 'w-edit-1',
  name: 'Rower miejski',
  platform: 'OLX',
  query: 'rower',
  searchUrl: null,
  minPrice: 500,
  maxPrice: 1200,
  aiRequirements: 'Stan bardzo dobry',
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

function renderDialog(
  props: Partial<React.ComponentProps<typeof WatcherFormDialog>> = {},
) {
  const onClose = props.onClose ?? vi.fn();
  const onSaved = props.onSaved ?? vi.fn();

  return {
    onClose,
    onSaved,
    ...renderWithProviders(
      <WatcherFormDialog
        isOpen={props.isOpen ?? true}
        watcher={props.watcher ?? null}
        onClose={onClose}
        onSaved={onSaved}
      />,
      {
        auth: {
          status: 'authenticated',
          user: testUser,
          accessToken: 'token-123',
        },
      },
    ),
  };
}

describe('WatcherFormDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a watcher in query mode without sending searchUrl', async () => {
    const user = userEvent.setup();
    const created: Watcher = {
      ...existingQueryWatcher,
      id: 'w-created',
      name: 'Laptop Dell',
      query: 'dell latitude',
      minPrice: 1000,
      maxPrice: 2500,
      aiRequirements: null,
    };
    vi.mocked(watchersApi.createWatcher).mockResolvedValueOnce(created);

    const { onSaved } = renderDialog();

    expect(
      screen.getByText(/Domyślnie analiza zdjęć jest wyłączona/i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nazwa alertu'), 'Laptop Dell');
    await user.type(
      screen.getByLabelText('Fraza wyszukiwania'),
      'dell latitude',
    );
    await user.type(screen.getByLabelText('Cena minimalna (zł)'), '1000');
    await user.type(screen.getByLabelText('Cena maksymalna (zł)'), '2500');
    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    await waitFor(() => {
      expect(watchersApi.createWatcher).toHaveBeenCalledTimes(1);
    });

    const payload = vi.mocked(watchersApi.createWatcher).mock.calls[0][0];
    expect(payload).toEqual({
      name: 'Laptop Dell',
      platform: 'OLX',
      query: 'dell latitude',
      minPrice: 1000,
      maxPrice: 2500,
      aiMatchThreshold: 75,
      aiReviewThreshold: 45,
      aiAnalyzeImages: false,
      isActive: true,
    });
    expect('searchUrl' in payload).toBe(false);
    expect(onSaved).toHaveBeenCalledWith(created, 'create');
  });

  it('creates a watcher in searchUrl mode with AI config without sending query/prices', async () => {
    const user = userEvent.setup();
    const created: Watcher = {
      ...existingQueryWatcher,
      id: 'w-vinted',
      name: 'Buty New Balance',
      platform: 'VINTED',
      query: null,
      minPrice: null,
      maxPrice: null,
      searchUrl: 'https://www.vinted.pl/catalog?search_text=new%20balance',
      aiRequirements: 'Rozmiar 43',
      aiMatchThreshold: 80,
      aiReviewThreshold: 50,
      aiAnalyzeImages: true,
    };
    vi.mocked(watchersApi.createWatcher).mockResolvedValueOnce(created);

    const { onSaved } = renderDialog();

    await user.type(screen.getByLabelText('Nazwa alertu'), 'Buty New Balance');
    await user.selectOptions(screen.getByLabelText('Platforma'), 'VINTED');
    await user.click(screen.getByRole('radio', { name: 'Gotowy link' }));
    await user.type(
      screen.getByLabelText('Link do wyszukiwania'),
      'https://www.vinted.pl/catalog?search_text=new%20balance',
    );
    await user.type(
      screen.getByLabelText('Dodatkowe wymagania dla AI'),
      'Rozmiar 43',
    );

    const matchInput = screen.getByLabelText(
      'Próg pewnego dopasowania (0–100)',
    );
    const reviewInput = screen.getByLabelText(
      'Próg do ręcznego przeglądu (0–100)',
    );
    await user.clear(matchInput);
    await user.type(matchInput, '80');
    await user.clear(reviewInput);
    await user.type(reviewInput, '50');
    await user.click(screen.getByLabelText(/Analizuj zdjęcia ogłoszeń/i));
    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    await waitFor(() => {
      expect(watchersApi.createWatcher).toHaveBeenCalledTimes(1);
    });

    const payload = vi.mocked(watchersApi.createWatcher).mock.calls[0][0];
    expect(payload).toEqual({
      name: 'Buty New Balance',
      platform: 'VINTED',
      searchUrl: 'https://www.vinted.pl/catalog?search_text=new%20balance',
      aiRequirements: 'Rozmiar 43',
      aiMatchThreshold: 80,
      aiReviewThreshold: 50,
      aiAnalyzeImages: true,
      isActive: true,
    });
    expect('query' in payload).toBe(false);
    expect('minPrice' in payload).toBe(false);
    expect('maxPrice' in payload).toBe(false);
    expect(onSaved).toHaveBeenCalledWith(created, 'create');
  });

  it('blocks HTTP submission on invalid price range and AI threshold order', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText('Nazwa alertu'), 'Testowy alert');
    await user.type(screen.getByLabelText('Fraza wyszukiwania'), 'telefon');
    await user.type(screen.getByLabelText('Cena minimalna (zł)'), '2000');
    await user.type(screen.getByLabelText('Cena maksymalna (zł)'), '1000');

    const matchInput = screen.getByLabelText(
      'Próg pewnego dopasowania (0–100)',
    );
    const reviewInput = screen.getByLabelText(
      'Próg do ręcznego przeglądu (0–100)',
    );
    await user.clear(matchInput);
    await user.type(matchInput, '40');
    await user.clear(reviewInput);
    await user.type(reviewInput, '60');

    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    expect(
      await screen.findByText(
        'Cena minimalna nie może być większa niż cena maksymalna.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Próg przeglądu nie może być większy niż próg dopasowania.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Cena maksymalna (zł)')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(
      screen.getByLabelText('Próg do ręcznego przeglądu (0–100)'),
    ).toHaveAttribute('aria-invalid', 'true');
    expect(watchersApi.createWatcher).not.toHaveBeenCalled();
  });

  it('blocks HTTP submission for mismatched platform host or non-HTTPS URL', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText('Nazwa alertu'), 'Test URL');
    await user.selectOptions(screen.getByLabelText('Platforma'), 'VINTED');
    await user.click(screen.getByRole('radio', { name: 'Gotowy link' }));

    const urlInput = screen.getByLabelText('Link do wyszukiwania');
    await user.type(urlInput, 'https://www.olx.pl/oferty/q-kurtka/');
    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    expect(
      await screen.findByText(
        /Podaj poprawny link HTTPS w domenie vinted\.pl/i,
      ),
    ).toBeInTheDocument();
    expect(watchersApi.createWatcher).not.toHaveBeenCalled();

    await user.clear(urlInput);
    await user.type(urlInput, 'http://www.vinted.pl/catalog?search_text=test');
    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    expect(
      await screen.findByText(
        /Podaj poprawny link HTTPS w domenie vinted\.pl/i,
      ),
    ).toBeInTheDocument();
    expect(watchersApi.createWatcher).not.toHaveBeenCalled();
  });

  it('sends explicit null for previous mode fields when switching from query to searchUrl in PATCH', async () => {
    const user = userEvent.setup();
    const updated: Watcher = {
      ...existingQueryWatcher,
      query: null,
      minPrice: null,
      maxPrice: null,
      searchUrl: 'https://www.olx.pl/oferty/q-rower/',
    };
    vi.mocked(watchersApi.updateWatcher).mockResolvedValueOnce(updated);

    const { onSaved } = renderDialog({ watcher: existingQueryWatcher });

    await user.click(screen.getByRole('radio', { name: 'Gotowy link' }));
    await user.type(
      screen.getByLabelText('Link do wyszukiwania'),
      'https://www.olx.pl/oferty/q-rower/',
    );
    await user.click(screen.getByRole('button', { name: 'Zapisz zmiany' }));

    await waitFor(() => {
      expect(watchersApi.updateWatcher).toHaveBeenCalledTimes(1);
    });

    expect(watchersApi.updateWatcher).toHaveBeenCalledWith('w-edit-1', {
      name: 'Rower miejski',
      platform: 'OLX',
      query: null,
      minPrice: null,
      maxPrice: null,
      searchUrl: 'https://www.olx.pl/oferty/q-rower/',
      aiRequirements: 'Stan bardzo dobry',
      aiMatchThreshold: 75,
      aiReviewThreshold: 45,
      aiAnalyzeImages: false,
      isActive: true,
    });
    expect(onSaved).toHaveBeenCalledWith(updated, 'edit');
  });

  it('keeps form open with user values and displays role="alert" on API error', async () => {
    const user = userEvent.setup();
    vi.mocked(watchersApi.createWatcher).mockRejectedValueOnce(
      new ApiError({
        statusCode: 500,
        messages: ['Internal server error'],
      }),
    );

    const { onSaved } = renderDialog();

    await user.type(screen.getByLabelText('Nazwa alertu'), 'Konsola PS5');
    await user.type(screen.getByLabelText('Fraza wyszukiwania'), 'ps5 slim');
    await user.click(screen.getByRole('button', { name: 'Zapisz alert' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );
    expect(screen.getByLabelText('Nazwa alertu')).toHaveValue('Konsola PS5');
    expect(screen.getByLabelText('Fraza wyszukiwania')).toHaveValue('ps5 slim');
    expect(
      screen.getByRole('button', { name: 'Zapisz alert' }),
    ).not.toBeDisabled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('closes dialog when pressing Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('traps focus inside dialog with Tab and Shift+Tab', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <div>
        <button type="button">Outside before</button>
        <WatcherFormDialog
          isOpen
          watcher={null}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
        <button type="button">Outside after</button>
      </div>,
      {
        auth: {
          status: 'authenticated',
          user: testUser,
          accessToken: 'token-123',
        },
      },
    );

    const closeButton = screen.getByRole('button', { name: 'Zamknij okno' });
    const nameInput = screen.getByLabelText('Nazwa alertu');
    const submitButton = screen.getByRole('button', { name: 'Zapisz alert' });

    expect(nameInput).toHaveFocus();

    await user.tab({ shift: true });
    expect(closeButton).toHaveFocus();

    await user.tab({ shift: true });
    expect(submitButton).toHaveFocus();

    await user.tab();
    expect(closeButton).toHaveFocus();
  });
});

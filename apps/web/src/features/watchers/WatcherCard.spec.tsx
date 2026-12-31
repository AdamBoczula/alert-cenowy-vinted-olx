import type { Watcher } from '@alert-cenowy/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders';
import { WatcherCard } from './WatcherCard';

const baseQueryWatcher: Watcher = {
  id: 'w-query',
  name: 'Laptop Dell',
  platform: 'OLX',
  query: 'dell latitude',
  searchUrl: null,
  minPrice: 1000,
  maxPrice: 2500,
  aiRequirements: 'Bez uszkodzeń matrycy',
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

const baseUrlWatcher: Watcher = {
  id: 'w-url',
  name: 'Kurtka Vinted',
  platform: 'VINTED',
  query: null,
  searchUrl: 'https://www.vinted.pl/catalog?search_text=kurtka',
  minPrice: null,
  maxPrice: null,
  aiRequirements: null,
  aiMatchThreshold: 80,
  aiReviewThreshold: 50,
  aiAnalyzeImages: true,
  isActive: false,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

describe('WatcherCard', () => {
  it('renders query mode details, AI description-only notice, and invokes callbacks', async () => {
    const user = userEvent.setup();
    const onToggleActive = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    renderWithProviders(
      <WatcherCard
        watcher={baseQueryWatcher}
        isToggling={false}
        onToggleActive={onToggleActive}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByText('Laptop Dell')).toBeInTheDocument();
    expect(screen.getByText('OLX')).toBeInTheDocument();
    expect(screen.getAllByText('Aktywny').length).toBeGreaterThan(0);
    expect(screen.getByText('dell latitude')).toBeInTheDocument();
    expect(screen.getByText('1000–2500 zł')).toBeInTheDocument();
    expect(
      screen.getByText('dopasowanie ≥ 75, przegląd ≥ 45'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Wyłączona (tylko opis ogłoszenia)'),
    ).toBeInTheDocument();
    expect(screen.getByText('Bez uszkodzeń matrycy')).toBeInTheDocument();

    const switchBtn = screen.getByRole('switch', {
      name: 'Wstrzymaj alert Laptop Dell',
    });
    expect(switchBtn).toHaveAttribute('aria-checked', 'true');

    await user.click(switchBtn);
    expect(onToggleActive).toHaveBeenCalledWith(baseQueryWatcher);

    await user.click(screen.getByRole('button', { name: 'Edytuj' }));
    expect(onEdit).toHaveBeenCalledWith(baseQueryWatcher);

    await user.click(screen.getByRole('button', { name: 'Usuń' }));
    expect(onDelete).toHaveBeenCalledWith(baseQueryWatcher);
  });

  it('renders safe external anchor for valid searchUrl and image analysis enabled label', () => {
    renderWithProviders(
      <WatcherCard
        watcher={baseUrlWatcher}
        isToggling={false}
        onToggleActive={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const link = screen.getByRole('link', {
      name: 'https://www.vinted.pl/catalog?search_text=kurtka',
    });
    expect(link).toHaveAttribute(
      'href',
      'https://www.vinted.pl/catalog?search_text=kurtka',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Włączona (opis i zdjęcia)')).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Wznów alert Kurtka Vinted' }),
    ).toHaveAttribute('aria-checked', 'false');
  });

  it('does NOT render an anchor element for unsafe or disallowed searchUrl', () => {
    const unsafeWatcher: Watcher = {
      ...baseUrlWatcher,
      searchUrl: 'javascript:alert(1)',
    };

    renderWithProviders(
      <WatcherCard
        watcher={unsafeWatcher}
        isToggling={false}
        onToggleActive={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Nieprawidłowy lub niedozwolony adres URL/i),
    ).toBeInTheDocument();
  });

  it('disables toggle switch with aria-busy while toggling and shows toggleError in role="alert"', () => {
    renderWithProviders(
      <WatcherCard
        watcher={baseQueryWatcher}
        isToggling
        toggleError="Wystąpił błąd serwera. Spróbuj ponownie za chwilę."
        onToggleActive={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const switchBtn = screen.getByRole('switch', {
      name: 'Wstrzymaj alert Laptop Dell',
    });
    expect(switchBtn).toBeDisabled();
    expect(switchBtn).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Wystąpił błąd serwera. Spróbuj ponownie za chwilę.',
    );
  });

  it('formats multi-thousand price ranges with Intl.NumberFormat pl-PL', () => {
    const expensiveWatcher: Watcher = {
      ...baseQueryWatcher,
      minPrice: 12000,
      maxPrice: 25000,
    };

    renderWithProviders(
      <WatcherCard
        watcher={expensiveWatcher}
        isToggling={false}
        onToggleActive={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const priceElement = screen.getByText('12 000–25 000 zł');
    expect(priceElement).toBeInTheDocument();
    expect(priceElement.textContent).toBe('12\u00a0000–25\u00a0000 zł');
  });
});

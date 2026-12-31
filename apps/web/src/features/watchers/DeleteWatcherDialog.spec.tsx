import type { Watcher } from '@alert-cenowy/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders';
import { DeleteWatcherDialog } from './DeleteWatcherDialog';

const watcher: Watcher = {
  id: 'w-1',
  name: 'iPhone 13 128GB',
  platform: 'OLX',
  query: 'iphone 13',
  searchUrl: null,
  minPrice: 1000,
  maxPrice: 2000,
  aiRequirements: null,
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

describe('DeleteWatcherDialog', () => {
  it('renders nothing when watcher is null', () => {
    renderWithProviders(
      <DeleteWatcherDialog
        watcher={null}
        isDeleting={false}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows watcher name and calls onCancel on Anuluj click', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    renderWithProviders(
      <DeleteWatcherDialog
        watcher={watcher}
        isDeleting={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Usuń alert' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('iPhone 13 128GB');

    await user.click(screen.getByRole('button', { name: 'Anuluj' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('calls onCancel on Escape without confirming deletion', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    renderWithProviders(
      <DeleteWatcherDialog
        watcher={watcher}
        isDeleting={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    await user.keyboard('{Escape}');

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('calls onConfirm with watcher when clicking Usuń alert', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    renderWithProviders(
      <DeleteWatcherDialog
        watcher={watcher}
        isDeleting={false}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Usuń alert' }));

    expect(onConfirm).toHaveBeenCalledWith(watcher);
  });

  it('displays error message in role="alert" and disables actions while deleting', () => {
    renderWithProviders(
      <DeleteWatcherDialog
        watcher={watcher}
        isDeleting
        error="Nie udało się usunąć alertu."
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nie udało się usunąć alertu.',
    );
    expect(screen.getByRole('button', { name: 'Anuluj' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Usuń alert' })).toBeDisabled();
  });

  it('traps focus inside dialog with Tab and Shift+Tab', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <div>
        <button type="button">Outside before</button>
        <DeleteWatcherDialog
          watcher={watcher}
          isDeleting={false}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
        />
        <button type="button">Outside after</button>
      </div>,
    );

    const cancelButton = screen.getByRole('button', { name: 'Anuluj' });
    const confirmButton = screen.getByRole('button', { name: 'Usuń alert' });

    expect(cancelButton).toHaveFocus();

    await user.tab({ shift: true });
    expect(confirmButton).toHaveFocus();

    await user.tab();
    expect(cancelButton).toHaveFocus();
  });
});

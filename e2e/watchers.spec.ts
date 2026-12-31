import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type ConsoleMessage, expect, type Page, test } from '@playwright/test';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';

const WEB_BASE_URL =
  process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173';
const DEFAULT_PASSWORD = 'BezpieczneHaslo123';

test.use({ baseURL: WEB_BASE_URL });

async function cleanupTestUsers(emails: string[]): Promise<void> {
  if (emails.length === 0) {
    return;
  }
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
    await client.query('DELETE FROM "users" WHERE "email" = ANY($1::text[])', [
      emails,
    ]);
  } finally {
    await client.end();
  }
}

function getPathname(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return null;
  }
}

function isExpectedUnauthorizedConsoleError(message: ConsoleMessage): boolean {
  if (!/failed to load resource.*status of 401/i.test(message.text())) {
    return false;
  }
  return getPathname(message.location().url) === '/api/auth/refresh';
}

async function expectNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    { label, overflow: dimensions.scrollWidth > dimensions.clientWidth },
    `Expected no horizontal overflow for ${label} (scrollWidth=${dimensions.scrollWidth}, clientWidth=${dimensions.clientWidth})`,
  ).toEqual({ label, overflow: false });
}

async function registerViaUi(page: Page, email: string): Promise<void> {
  await page.goto('/register');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Utwórz konto' }),
  ).toBeVisible();

  await page.getByLabel('Adres e-mail').fill(email);
  await page.getByLabel('Hasło', { exact: true }).fill(DEFAULT_PASSWORD);
  await page.getByLabel('Potwierdź hasło').fill(DEFAULT_PASSWORD);
  await page.getByRole('button', { name: 'Utwórz konto' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Panel użytkownika' }),
  ).toBeVisible();
}

test.describe('Watchers CRUD E2E flow', () => {
  test('supports empty state, creating OLX query and VINTED URL watchers, filtering, toggle, edit mode switch, reload persistence, delete cancel/confirm, account isolation, and RWD', async ({
    page,
  }) => {
    const emailA = `watchers-e2e-a-${randomUUID()}@example.local`;
    const emailB = `watchers-e2e-b-${randomUUID()}@example.local`;
    const usersToCleanup: string[] = [emailA, emailB];
    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];

    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('console', (message) => {
      if (message.type() !== 'error') {
        return;
      }
      if (isExpectedUnauthorizedConsoleError(message)) {
        return;
      }
      unexpectedConsoleErrors.push(
        `${message.text()} (${message.location().url || 'no-url'})`,
      );
    });

    try {
      await page.setViewportSize({ width: 1280, height: 720 });

      // 1. Register User A and verify empty Watchers state without old placeholder
      await registerViaUi(page, emailA);

      const watchersSection = page.getByRole('region', {
        name: 'Alerty cenowe',
      });
      await expect(
        watchersSection.getByRole('heading', { name: 'Twoje alerty' }),
      ).toBeVisible();
      await expect(
        watchersSection.getByRole('button', { name: 'Dodaj alert' }),
      ).toBeVisible();
      await expect(
        watchersSection.getByText('Nie masz jeszcze żadnych alertów'),
      ).toBeVisible();
      await expect(page.getByText(/Etap 5/i)).toHaveCount(0);

      await expectNoHorizontalOverflow(page, 'empty-desktop-1280x720');
      await page.setViewportSize({ width: 375, height: 812 });
      await expectNoHorizontalOverflow(page, 'empty-mobile-375x812');
      await page.setViewportSize({ width: 1280, height: 720 });

      // 2. Create OLX watcher in keyword + price range mode
      await watchersSection
        .getByRole('button', { name: 'Dodaj pierwszy alert' })
        .click();

      const createDialog = page.getByRole('dialog');
      await expect(
        createDialog.getByRole('heading', { name: 'Dodaj alert' }),
      ).toBeVisible();

      await createDialog.getByLabel('Nazwa alertu').fill('iPhone 13');
      await createDialog.getByLabel('Platforma').selectOption('OLX');
      await createDialog
        .getByLabel('Fraza wyszukiwania')
        .fill('iphone 13 128gb');
      await createDialog.getByLabel('Cena minimalna (zł)').fill('1200');
      await createDialog.getByLabel('Cena maksymalna (zł)').fill('2200');
      await createDialog.getByRole('button', { name: 'Zapisz alert' }).click();

      await expect(createDialog).toBeHidden();
      await expect(
        watchersSection.getByText('Alert „iPhone 13” został utworzony.'),
      ).toBeVisible();

      const olxCard = watchersSection
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'iPhone 13' }) });
      await expect(olxCard).toBeVisible();
      await expect(olxCard.getByText('OLX', { exact: true })).toBeVisible();
      await expect(olxCard.getByText('iphone 13 128gb')).toBeVisible();
      await expect(olxCard.getByText('1200–2200 zł')).toBeVisible();
      await expect(
        olxCard.getByText('dopasowanie ≥ 75, przegląd ≥ 45'),
      ).toBeVisible();
      await expect(
        olxCard.getByText('Wyłączona (tylko opis ogłoszenia)'),
      ).toBeVisible();

      // 3. Create VINTED watcher in searchUrl mode with custom AI settings
      const vintedUrl =
        'https://www.vinted.pl/catalog?search_text=kurtka-zimowa-bardzo-dlugi-parametr-dla-testu-responsywnosci';
      await watchersSection
        .getByRole('button', { name: 'Dodaj alert' })
        .click();

      const vintedDialog = page.getByRole('dialog');
      await expect(vintedDialog).toBeVisible();
      await vintedDialog.getByLabel('Nazwa alertu').fill('Kurtka zimowa');
      await vintedDialog.getByLabel('Platforma').selectOption('VINTED');
      await vintedDialog.getByRole('radio', { name: 'Gotowy link' }).click();
      await vintedDialog.getByLabel('Link do wyszukiwania').fill(vintedUrl);
      await vintedDialog
        .getByLabel('Dodatkowe wymagania dla AI')
        .fill('Stan bardzo dobry, rozmiar M');
      await vintedDialog
        .getByLabel('Próg pewnego dopasowania (0–100)')
        .fill('80');
      await vintedDialog
        .getByLabel('Próg do ręcznego przeglądu (0–100)')
        .fill('50');
      await vintedDialog
        .getByLabel('Analizuj zdjęcia ogłoszeń (domyślnie wyłączone)')
        .check();
      await vintedDialog.getByRole('button', { name: 'Zapisz alert' }).click();

      await expect(vintedDialog).toBeHidden();
      const vintedCard = watchersSection
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'Kurtka zimowa' }) });
      await expect(vintedCard).toBeVisible();
      await expect(
        vintedCard.getByText('Vinted', { exact: true }),
      ).toBeVisible();
      const vintedLink = vintedCard.getByRole('link', { name: vintedUrl });
      await expect(vintedLink).toBeVisible();
      await expect(vintedLink).toHaveAttribute('target', '_blank');
      await expect(vintedLink).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(
        vintedCard.getByText('dopasowanie ≥ 80, przegląd ≥ 50'),
      ).toBeVisible();
      await expect(
        vintedCard.getByText('Włączona (opis i zdjęcia)'),
      ).toBeVisible();
      await expect(
        vintedCard.getByText('Stan bardzo dobry, rozmiar M'),
      ).toBeVisible();

      // 4. Verify RWD (no horizontal scroll) with populated list on 375x812 and 1280x720
      await expectNoHorizontalOverflow(page, 'populated-desktop-1280x720');
      await page.setViewportSize({ width: 375, height: 812 });
      await expectNoHorizontalOverflow(page, 'populated-mobile-375x812');

      await watchersSection
        .getByRole('button', { name: 'Dodaj alert' })
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectNoHorizontalOverflow(page, 'form-dialog-mobile-375x812');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();

      await page.setViewportSize({ width: 1280, height: 720 });

      // 5. Toggle isActive on OLX watcher (active -> paused)
      const pauseSwitch = olxCard.getByRole('switch', {
        name: 'Wstrzymaj alert iPhone 13',
      });
      await pauseSwitch.click();
      await expect(
        watchersSection.getByText('Alert „iPhone 13” został wstrzymany.'),
      ).toBeVisible();
      await expect(
        olxCard.getByRole('switch', { name: 'Wznów alert iPhone 13' }),
      ).toHaveAttribute('aria-checked', 'false');

      // 6. Filter by platform and status
      const platformFilter = watchersSection.getByLabel('Platforma');
      const statusFilter = watchersSection.getByLabel('Status');

      await platformFilter.selectOption('VINTED');
      await expect(vintedCard).toBeVisible();
      await expect(olxCard).toBeHidden();

      await statusFilter.selectOption('false');
      await expect(
        watchersSection.getByText('Brak alertów pasujących do filtrów'),
      ).toBeVisible();

      await watchersSection
        .getByRole('button', { name: 'Wyczyść filtry' })
        .first()
        .click();
      await expect(olxCard).toBeVisible();
      await expect(vintedCard).toBeVisible();

      await platformFilter.selectOption('OLX');
      await statusFilter.selectOption('false');
      await expect(olxCard).toBeVisible();
      await expect(vintedCard).toBeHidden();

      await watchersSection
        .getByRole('button', { name: 'Wyczyść filtry' })
        .click();
      await expect(olxCard).toBeVisible();
      await expect(vintedCard).toBeVisible();

      // 7. Edit OLX watcher and switch search mode from query to searchUrl
      const switchedOlxUrl = 'https://www.olx.pl/oferty/q-iphone-13/';
      await olxCard.getByRole('button', { name: 'Edytuj' }).click();
      const editDialog = page.getByRole('dialog');
      await expect(
        editDialog.getByRole('heading', { name: 'Edytuj alert' }),
      ).toBeVisible();

      await editDialog.getByLabel('Nazwa alertu').fill('iPhone 13 Link');
      await editDialog.getByRole('radio', { name: 'Gotowy link' }).click();
      await editDialog.getByLabel('Link do wyszukiwania').fill(switchedOlxUrl);
      await editDialog.getByRole('button', { name: 'Zapisz zmiany' }).click();

      await expect(editDialog).toBeHidden();
      await expect(
        watchersSection.getByText(
          'Alert „iPhone 13 Link” został zaktualizowany.',
        ),
      ).toBeVisible();

      const olxUpdatedCard = watchersSection
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'iPhone 13 Link' }) });
      await expect(olxUpdatedCard).toBeVisible();
      await expect(
        olxUpdatedCard.getByRole('link', { name: switchedOlxUrl }),
      ).toBeVisible();
      await expect(olxUpdatedCard.getByText('iphone 13 128gb')).toHaveCount(0);

      // 8. Reload page and verify persistence from PostgreSQL
      await page.reload();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Panel użytkownika' }),
      ).toBeVisible();

      const reloadedOlxCard = watchersSection
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'iPhone 13 Link' }) });
      const reloadedVintedCard = watchersSection
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'Kurtka zimowa' }) });

      await expect(reloadedOlxCard).toBeVisible();
      await expect(
        reloadedOlxCard.getByRole('link', { name: switchedOlxUrl }),
      ).toBeVisible();
      await expect(
        reloadedOlxCard.getByRole('switch', {
          name: 'Wznów alert iPhone 13 Link',
        }),
      ).toHaveAttribute('aria-checked', 'false');

      await expect(reloadedVintedCard).toBeVisible();
      await expect(
        reloadedVintedCard.getByRole('link', { name: vintedUrl }),
      ).toBeVisible();
      await expect(
        reloadedVintedCard.getByText('Włączona (opis i zdjęcia)'),
      ).toBeVisible();

      // 9. Delete dialog: cancel button, Escape, then confirm deletion
      await reloadedOlxCard.getByRole('button', { name: 'Usuń' }).click();
      const deleteDialog = page.getByRole('dialog');
      await expect(
        deleteDialog.getByRole('heading', { name: 'Usuń alert' }),
      ).toBeVisible();
      await expect(deleteDialog.getByText(/iPhone 13 Link/)).toBeVisible();

      await deleteDialog.getByRole('button', { name: 'Anuluj' }).click();
      await expect(deleteDialog).toBeHidden();
      await expect(reloadedOlxCard).toBeVisible();

      await reloadedOlxCard.getByRole('button', { name: 'Usuń' }).click();
      await expect(deleteDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(deleteDialog).toBeHidden();
      await expect(reloadedOlxCard).toBeVisible();

      await reloadedOlxCard.getByRole('button', { name: 'Usuń' }).click();
      await expect(deleteDialog).toBeVisible();
      await deleteDialog.getByRole('button', { name: 'Usuń alert' }).click();
      await expect(deleteDialog).toBeHidden();
      await expect(
        watchersSection.getByText('Alert „iPhone 13 Link” został usunięty.'),
      ).toBeVisible();
      await expect(reloadedOlxCard).toHaveCount(0);
      await expect(reloadedVintedCard).toBeVisible();

      // 10. Logout User A and register/log in as User B (confirm zero cross-account leak)
      await page.getByRole('button', { name: 'Wyloguj' }).click();
      await expect(page).toHaveURL(/\/login$/);

      await registerViaUi(page, emailB);
      await expect(
        watchersSection.getByText('Nie masz jeszcze żadnych alertów'),
      ).toBeVisible();
      await expect(watchersSection.getByText('Kurtka zimowa')).toHaveCount(0);
      await expect(watchersSection.getByText('iPhone 13 Link')).toHaveCount(0);

      expect(pageErrors).toEqual([]);
      expect(unexpectedConsoleErrors).toEqual([]);
    } finally {
      await cleanupTestUsers(usersToCleanup);
    }
  });
});

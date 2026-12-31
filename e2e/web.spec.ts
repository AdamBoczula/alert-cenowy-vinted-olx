import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type ConsoleMessage, expect, test } from '@playwright/test';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';

const WEB_BASE_URL =
  process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173';
const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/auth';
const DEFAULT_PASSWORD = 'BezpieczneHaslo123';
const WRONG_PASSWORD = 'NiepoprawneHaslo123';

test.use({ baseURL: WEB_BASE_URL });

async function cleanupTestUser(email: string): Promise<void> {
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
    await client.query('DELETE FROM "users" WHERE "email" = $1', [email]);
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
  const pathname = getPathname(message.location().url);
  return pathname === '/api/auth/refresh' || pathname === '/api/auth/login';
}

test.describe('Web frontend E2E flow', () => {
  test('completes guest redirect, register, storage safety check, reload, route guards, logout, failed/valid login, and 404 recovery', async ({
    page,
    context,
  }) => {
    const email = `web-e2e-${randomUUID()}@example.local`;
    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];
    const unauthorizedResponses: string[] = [];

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
    page.on('response', (response) => {
      if (response.status() === 401) {
        const pathname = getPathname(response.url()) ?? response.url();
        unauthorizedResponses.push(pathname);
      }
    });

    try {
      // 1. Guest visiting / is redirected to /login without session-expired error
      await page.goto('/');
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Zaloguj się' }),
      ).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);

      // 2. Navigate to /register and create a new account
      await page.getByRole('link', { name: 'Zarejestruj się' }).click();
      await expect(page).toHaveURL(/\/register$/);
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

      const profileSection = page.getByRole('region', { name: 'Twój profil' });
      await expect(profileSection.getByText(email)).toBeVisible();

      const statusSection = page.getByRole('region', {
        name: 'Status infrastruktury',
      });
      await expect(
        statusSection.getByText('OK — system sprawny'),
      ).toBeVisible();
      await expect(statusSection.getByText('Działa (OK)')).toBeVisible();
      await expect(statusSection.getByText('Połączona (up)')).toBeVisible();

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

      // 3. Verify browser storage security and HttpOnly cookie attributes
      const assertNoSessionInWebStorage = async (): Promise<void> => {
        const snapshot = await page.evaluate(() => ({
          localStorageKeys: Object.keys(window.localStorage),
          sessionStorageKeys: Object.keys(window.sessionStorage),
          localStorageDump: JSON.stringify(window.localStorage),
          sessionStorageDump: JSON.stringify(window.sessionStorage),
          documentCookie: document.cookie,
        }));

        expect(snapshot.localStorageKeys).toEqual([]);
        expect(snapshot.sessionStorageKeys).toEqual([]);
        expect(snapshot.localStorageDump).not.toMatch(
          /accessToken|refreshToken|refresh_token/i,
        );
        expect(snapshot.sessionStorageDump).not.toMatch(
          /accessToken|refreshToken|refresh_token/i,
        );
        expect(snapshot.documentCookie).not.toMatch(
          /accessToken|refreshToken|refresh_token/i,
        );
      };

      await assertNoSessionInWebStorage();

      const cookies = await context.cookies();
      const refreshCookie = cookies.find(
        (cookie) => cookie.name === REFRESH_COOKIE_NAME,
      );
      expect(refreshCookie).toBeDefined();
      expect(refreshCookie?.value.length).toBeGreaterThan(20);
      expect(refreshCookie?.httpOnly).toBe(true);
      expect(refreshCookie?.sameSite).toBe('Strict');
      expect(refreshCookie?.path).toBe(REFRESH_COOKIE_PATH);

      // 4. Reload / restores session via HttpOnly cookie
      const refreshResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          getPathname(response.url()) === '/api/auth/refresh',
      );
      await page.reload();
      const refreshResponse = await refreshResponsePromise;
      expect(refreshResponse.status()).toBe(200);

      await expect(page).toHaveURL(/\/$/);
      await expect(profileSection.getByText(email)).toBeVisible();
      await assertNoSessionInWebStorage();

      // 5. GuestOnlyRoute redirects authenticated user from /login and /register to /
      await page.goto('/login');
      await expect(page).toHaveURL(/\/$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Panel użytkownika' }),
      ).toBeVisible();

      await page.goto('/register');
      await expect(page).toHaveURL(/\/$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Panel użytkownika' }),
      ).toBeVisible();

      // 6. Logout redirects to /login and subsequent visit to / redirects back to /login
      await page.getByRole('button', { name: 'Wyloguj' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Zaloguj się' }),
      ).toBeVisible();

      await page.goto('/');
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('alert')).toHaveCount(0);

      // 7. Invalid password on /login shows generic 401 alert
      await page.getByLabel('Adres e-mail').fill(email);
      await page.getByLabel('Hasło', { exact: true }).fill(WRONG_PASSWORD);
      const failedLoginPromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          getPathname(response.url()) === '/api/auth/login',
      );
      await page.getByRole('button', { name: 'Zaloguj się' }).click();
      const failedLoginResponse = await failedLoginPromise;
      expect(failedLoginResponse.status()).toBe(401);

      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('alert')).toHaveText(
        'Nieprawidłowy adres e-mail lub hasło.',
      );

      // 8. Valid login with the same credentials redirects to /
      await page.getByLabel('Hasło', { exact: true }).fill(DEFAULT_PASSWORD);
      await page.getByRole('button', { name: 'Zaloguj się' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(profileSection.getByText(email)).toBeVisible();
      await assertNoSessionInWebStorage();

      // 9. Unknown route renders Polish 404 screen with working back link
      await page.goto('/nie-istnieje');
      await expect(page.getByText('Błąd 404')).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Nie znaleziono strony' }),
      ).toBeVisible();
      await page.getByRole('link', { name: 'Wróć do panelu głównego' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(profileSection.getByText(email)).toBeVisible();

      // Assert exact expected 401 responses and zero unexpected console/page errors
      expect(unauthorizedResponses.sort()).toEqual([
        '/api/auth/login',
        '/api/auth/refresh',
        '/api/auth/refresh',
      ]);
      expect(pageErrors).toEqual([]);
      expect(unexpectedConsoleErrors).toEqual([]);
    } finally {
      await cleanupTestUser(email);
    }
  });
});

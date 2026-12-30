import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';

const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/auth';
const DEFAULT_PASSWORD = 'BezpieczneHaslo123';

interface AuthResponsePayload {
  user: {
    id: string;
    email: string;
    createdAt: string;
  };
  accessToken: string;
}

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

async function openOperation(
  page: Page,
  operationId: string,
): Promise<Locator> {
  const opBlock = page.locator(`#${operationId}`);
  await expect(opBlock).toBeVisible();

  const summaryControl = opBlock.locator('.opblock-summary-control');
  const expanded = await summaryControl.getAttribute('aria-expanded');
  if (expanded !== 'true') {
    await summaryControl.click();
  }

  const executeButton = opBlock.getByRole('button', { name: 'Execute' });
  const tryItOutButton = opBlock.getByRole('button', { name: 'Try it out' });

  await expect(tryItOutButton.or(executeButton)).toBeVisible();
  if (await tryItOutButton.isVisible()) {
    await tryItOutButton.click();
  }

  await expect(executeButton).toBeVisible();
  return opBlock;
}

async function executeAndWaitForResponse(
  page: Page,
  opBlock: Locator,
  method: string,
  pathSuffix: string,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === method &&
        new URL(res.url()).pathname === pathSuffix,
    ),
    opBlock.getByRole('button', { name: 'Execute' }).click(),
  ]);

  return response;
}

test.describe('Swagger UI (Chromium)', () => {
  test('renders health and auth tags with Authorize button and no console/page errors (REQ-DOCS-01)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    const response = await page.goto('/api/docs');
    expect(response?.status()).toBe(200);

    await expect(page.locator('.opblock-tag[data-tag="health"]')).toBeVisible();
    await expect(page.locator('.opblock-tag[data-tag="auth"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Authorize' })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('executes full register -> Bearer/me -> reload -> refresh -> logout -> refresh(401) flow (REQ-DOCS-04, REQ-DOCS-05, REQ-DOCS-06)', async ({
    page,
    context,
  }) => {
    const email = `swagger-e2e-${randomUUID()}@example.com`;

    try {
      const gotoRes = await page.goto('/api/docs');
      expect(gotoRes?.status()).toBe(200);

      // 1. Register via Swagger UI -> 201 + HttpOnly cookie (invisible to document.cookie)
      const registerOp = await openOperation(
        page,
        'operations-auth-AuthController_register',
      );
      const registerTextarea = registerOp.locator('textarea.body-param__text');
      await expect(registerTextarea).toBeVisible();
      await registerTextarea.fill(
        JSON.stringify({ email, password: DEFAULT_PASSWORD }, null, 2),
      );

      const registerResponse = await executeAndWaitForResponse(
        page,
        registerOp,
        'POST',
        '/api/auth/register',
      );
      expect(registerResponse.status()).toBe(201);

      const registerPayload =
        (await registerResponse.json()) as AuthResponsePayload;
      expect(registerPayload.user.email).toBe(email);
      expect(registerPayload.accessToken.length).toBeGreaterThan(20);

      const cookiesAfterRegister = await context.cookies();
      const refreshCookie = cookiesAfterRegister.find(
        (cookie) => cookie.name === REFRESH_COOKIE_NAME,
      );
      expect(refreshCookie).toBeDefined();
      expect(refreshCookie?.httpOnly).toBe(true);
      expect(refreshCookie?.sameSite).toBe('Strict');
      expect(refreshCookie?.path).toBe(REFRESH_COOKIE_PATH);
      const initialRefreshValue = refreshCookie?.value ?? '';
      expect(initialRefreshValue.length).toBeGreaterThan(20);

      const documentCookie = await page.evaluate(() => document.cookie);
      expect(documentCookie).not.toContain(REFRESH_COOKIE_NAME);

      // 2. Authorize with Bearer accessToken -> GET /api/auth/me returns 200
      await page.getByRole('button', { name: 'Authorize' }).click();
      const authModal = page.locator('.dialog-ux');
      await expect(authModal).toBeVisible();

      const bearerSection = authModal
        .locator('.auth-container')
        .filter({ hasText: /bearer\s*\(http,\s*Bearer\)/i })
        .first();
      await expect(bearerSection).toBeVisible();

      const bearerInput = bearerSection.locator('input');
      await bearerInput.fill(registerPayload.accessToken);
      await bearerSection
        .getByRole('button', { name: 'Apply credentials', exact: true })
        .click();
      await expect(
        bearerSection.locator('button', { hasText: 'Logout' }),
      ).toBeVisible();

      await bearerSection
        .getByRole('button', { name: 'Close', exact: true })
        .click();
      await expect(authModal).toBeHidden();

      const meOp = await openOperation(
        page,
        'operations-auth-AuthController_getMe',
      );
      const meResponse = await executeAndWaitForResponse(
        page,
        meOp,
        'GET',
        '/api/auth/me',
      );
      expect(meResponse.status()).toBe(200);
      expect(meResponse.request().headers()['authorization']).toBe(
        `Bearer ${registerPayload.accessToken}`,
      );
      const mePayload = (await meResponse.json()) as { email: string };
      expect(mePayload.email).toBe(email);

      // 3. Reload -> persistAuthorization keeps Bearer token -> GET /api/auth/me returns 200
      await page.reload();
      const meOpAfterReload = await openOperation(
        page,
        'operations-auth-AuthController_getMe',
      );
      const meResponseAfterReload = await executeAndWaitForResponse(
        page,
        meOpAfterReload,
        'GET',
        '/api/auth/me',
      );
      expect(meResponseAfterReload.status()).toBe(200);
      expect(meResponseAfterReload.request().headers()['authorization']).toBe(
        `Bearer ${registerPayload.accessToken}`,
      );
      const mePayloadAfterReload = (await meResponseAfterReload.json()) as {
        email: string;
      };
      expect(mePayloadAfterReload.email).toBe(email);

      // 4. POST /api/auth/refresh (without JSON body) -> 200 + rotated refresh_token cookie
      const refreshOp = await openOperation(
        page,
        'operations-auth-AuthController_refresh',
      );
      const refreshResponse = await executeAndWaitForResponse(
        page,
        refreshOp,
        'POST',
        '/api/auth/refresh',
      );
      expect(refreshResponse.status()).toBe(200);
      expect(refreshResponse.request().postData()).toBeNull();

      const cookiesAfterRefresh = await context.cookies();
      const rotatedCookie = cookiesAfterRefresh.find(
        (cookie) => cookie.name === REFRESH_COOKIE_NAME,
      );
      expect(rotatedCookie).toBeDefined();
      expect(rotatedCookie?.httpOnly).toBe(true);
      expect(rotatedCookie?.sameSite).toBe('Strict');
      expect(rotatedCookie?.path).toBe(REFRESH_COOKIE_PATH);
      expect(rotatedCookie?.value).not.toBe(initialRefreshValue);

      // 5. POST /api/auth/logout -> 204 + refresh_token cookie removed
      const logoutOp = await openOperation(
        page,
        'operations-auth-AuthController_logout',
      );
      const logoutResponse = await executeAndWaitForResponse(
        page,
        logoutOp,
        'POST',
        '/api/auth/logout',
      );
      expect(logoutResponse.status()).toBe(204);

      const cookiesAfterLogout = await context.cookies();
      expect(
        cookiesAfterLogout.find(
          (cookie) => cookie.name === REFRESH_COOKIE_NAME,
        ),
      ).toBeUndefined();

      // 6. Subsequent POST /api/auth/refresh -> 401
      const refreshAfterLogoutResponse = await executeAndWaitForResponse(
        page,
        refreshOp,
        'POST',
        '/api/auth/refresh',
      );
      expect(refreshAfterLogoutResponse.status()).toBe(401);
    } finally {
      await cleanupTestUser(email);
    }
  });
});

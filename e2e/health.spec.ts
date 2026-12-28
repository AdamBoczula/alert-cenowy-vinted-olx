import { expect, test } from '@playwright/test';

test.describe('Health endpoint smoke tests', () => {
  test('GET /api/health returns valid JSON payload via APIRequestContext', async ({
    request,
  }) => {
    const response = await request.get('/api/health');

    expect(response.ok()).toBe(true);
    expect(response.status()).toBe(200);

    const body = (await response.json()) as {
      status: string;
      service: string;
      timestamp: string;
      uptimeSeconds: number;
    };

    expect(body.status).toBe('ok');
    expect(body.service).toBe('alert-cenowy-api');
    expect(typeof body.uptimeSeconds).toBe('number');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  test('Chromium browser loads /api/health and displays status ok', async ({
    page,
  }) => {
    const response = await page.goto('/api/health');

    expect(response).not.toBeNull();
    expect(response?.status()).toBe(200);

    const content = await page.textContent('body');
    expect(content).toContain('"status":"ok"');
    expect(content).toContain('"service":"alert-cenowy-api"');
  });
});

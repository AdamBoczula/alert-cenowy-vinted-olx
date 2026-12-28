import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const ISO_8601_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const EXPECTED_READINESS_KEYS = ['database', 'service', 'status', 'timestamp'];

function expectValidIsoTimestamp(value: string): void {
  expect(typeof value).toBe('string');
  expect(value).toMatch(ISO_8601_UTC_REGEX);
  expect(Number.isNaN(Date.parse(value))).toBe(false);
}

function expectValidHealthPayload(body: HealthResponse): void {
  expect(body.status).toBe('ok');
  expect(body.service).toBe('alert-cenowy-api');
  expect(typeof body.uptimeSeconds).toBe('number');
  expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  expectValidIsoTimestamp(body.timestamp);
}

function extractDatabaseSecrets(): string[] {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return [];
  }

  try {
    const parsed = new URL(databaseUrl);
    const candidates = [parsed.username, parsed.password]
      .filter((value) => value.length > 0)
      .map((value) => decodeURIComponent(value));
    return Array.from(new Set(candidates));
  } catch {
    return [];
  }
}

function expectNoSensitiveDetailsInReadinessError(
  body: ReadinessResponse,
): void {
  const serialized = JSON.stringify(body);
  const lowerSerialized = serialized.toLowerCase();

  expect(lowerSerialized.includes('postgresql://')).toBe(false);
  expect(lowerSerialized.includes('database_url')).toBe(false);
  expect(lowerSerialized.includes('stack')).toBe(false);
  expect(lowerSerialized.includes('password')).toBe(false);

  for (const secret of extractDatabaseSecrets()) {
    expect(serialized.includes(secret)).toBe(false);
  }
}

function expectValidUnavailableReadinessPayload(body: ReadinessResponse): void {
  expect(Object.keys(body).sort()).toEqual(EXPECTED_READINESS_KEYS);
  expect(body.status).toBe('error');
  expect(body.service).toBe('alert-cenowy-api');
  expect(body.database).toBe('down');
  expectValidIsoTimestamp(body.timestamp);
  expectNoSensitiveDetailsInReadinessError(body);
}

describe('Health and Readiness (e2e)', () => {
  describe('when PostgreSQL is available', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleFixture.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /api/health returns 200 and valid HealthResponse payload', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health')
        .expect(200);

      expectValidHealthPayload(response.body as HealthResponse);
    });

    it('GET /api/health/ready returns 200 and valid ReadinessResponse payload', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(200);

      const body = response.body as ReadinessResponse;
      expect(Object.keys(body).sort()).toEqual(EXPECTED_READINESS_KEYS);
      expect(body.status).toBe('ok');
      expect(body.service).toBe('alert-cenowy-api');
      expect(body.database).toBe('up');
      expectValidIsoTimestamp(body.timestamp);
    });
  });

  describe('when database connection fails (mocked PrismaService)', () => {
    let app: INestApplication<App>;
    const mockPrismaService = {
      checkReadiness: jest.fn<Promise<boolean>, [number?]>(),
    };

    beforeAll(async () => {
      mockPrismaService.checkReadiness.mockResolvedValue(false);

      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PrismaService)
        .useValue(mockPrismaService)
        .compile();

      app = moduleFixture.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /api/health/ready returns 503 with exact 4 keys and no secrets', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(503);

      expectValidUnavailableReadinessPayload(
        response.body as ReadinessResponse,
      );
      expect(mockPrismaService.checkReadiness).toHaveBeenCalled();
    });

    it('GET /api/health remains 200 OK despite database unavailability', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health')
        .expect(200);

      expectValidHealthPayload(response.body as HealthResponse);
    });
  });

  describe('when database readiness check times out', () => {
    let app: INestApplication<App>;
    let prismaService: PrismaService;
    let releaseHungQuery: (() => void) | undefined;
    let queryRawSpy: jest.SpyInstance;
    let checkReadinessSpy: jest.SpyInstance;

    beforeAll(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleFixture.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();

      prismaService = app.get(PrismaService);
      const originalCheckReadiness =
        prismaService.checkReadiness.bind(prismaService);

      queryRawSpy = jest.spyOn(prismaService, '$queryRaw').mockImplementation(
        () =>
          new Promise((resolve) => {
            releaseHungQuery = () => resolve([{ '?column?': 1 }]);
          }) as ReturnType<PrismaService['$queryRaw']>,
      );

      checkReadinessSpy = jest
        .spyOn(prismaService, 'checkReadiness')
        .mockImplementation(() => originalCheckReadiness(50));
    });

    afterAll(async () => {
      releaseHungQuery?.();
      queryRawSpy?.mockRestore();
      checkReadinessSpy?.mockRestore();
      await app.close();
    });

    it('GET /api/health/ready returns 503 on timeout without leaking details', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(503);

      expectValidUnavailableReadinessPayload(
        response.body as ReadinessResponse,
      );
      expect(queryRawSpy).toHaveBeenCalled();
    });

    it('GET /api/health remains 200 OK during readiness timeout', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/health')
        .expect(200);

      expectValidHealthPayload(response.body as HealthResponse);
    });
  });
});

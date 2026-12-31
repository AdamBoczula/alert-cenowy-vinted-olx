import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  type AuthResponse,
  type Watcher,
  WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  WATCHER_DEFAULT_IS_ACTIVE,
} from '@alert-cenowy/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { setupSwagger } from '../src/swagger';
import { SWAGGER_BEARER_SECURITY_NAME } from '../src/swagger.config';

const DEFAULT_PASSWORD = 'BezpieczneHaslo123';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_8601_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const POLISH_DIACRITICS_REGEX = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;
const POLISH_WORDS_REGEX =
  /\b(alerty|alertów|użytkownik|użytkownika|szukaj|fraza|ceny|cena|zdjęcia|zdjęć|wymagania|ustawienia|etap|wkrótce|błąd|usuń|edytuj|dodaj|wstrzymany|aktywny|włączona|wyłączona)\b/i;

const EXPECTED_WATCHER_KEYS = [
  'aiAnalyzeImages',
  'aiMatchThreshold',
  'aiRequirements',
  'aiReviewThreshold',
  'createdAt',
  'id',
  'isActive',
  'maxPrice',
  'minPrice',
  'name',
  'platform',
  'query',
  'searchUrl',
  'updatedAt',
];

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
const ORIGINAL_SWAGGER_ENABLED = process.env.SWAGGER_ENABLED;

interface TestUser {
  id: string;
  email: string;
  accessToken: string;
}

interface OpenApiExampleObject {
  summary?: string;
  value?: Record<string, unknown>;
}

interface OpenApiRequestBodyObject {
  content?: Record<
    string,
    {
      schema?: Record<string, unknown>;
      examples?: Record<string, OpenApiExampleObject>;
    }
  >;
}

interface OpenApiOperationObject {
  tags?: string[];
  summary?: string;
  description?: string;
  parameters?: Array<Record<string, unknown>>;
  requestBody?: OpenApiRequestBodyObject;
  responses?: Record<string, Record<string, unknown>>;
  security?: Array<Record<string, string[]>>;
}

interface OpenApiDocument {
  tags?: Array<{ name: string; description?: string }>;
  paths: Record<string, Record<string, OpenApiOperationObject>>;
  components?: {
    schemas?: Record<string, Record<string, unknown>>;
  };
}

function collectStrings(value: unknown, bucket: string[] = []): string[] {
  if (typeof value === 'string') {
    bucket.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, bucket);
    }
  } else if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      collectStrings(nested, bucket);
    }
  }
  return bucket;
}

function expectValidWatcherShape(body: unknown): Watcher {
  expect(typeof body).toBe('object');
  expect(body).not.toBeNull();
  const record = body as Record<string, unknown>;

  expect(Object.keys(record).sort()).toEqual(EXPECTED_WATCHER_KEYS);
  expect(record).not.toHaveProperty('userId');
  expect(typeof record.id).toBe('string');
  expect(record.id as string).toMatch(UUID_REGEX);
  expect(typeof record.createdAt).toBe('string');
  expect(record.createdAt as string).toMatch(ISO_8601_UTC_REGEX);
  expect(typeof record.updatedAt).toBe('string');
  expect(record.updatedAt as string).toMatch(ISO_8601_UTC_REGEX);

  return body as Watcher;
}

function bearerHeader(accessToken: string): { Authorization: string } {
  return { Authorization: `Bearer ${accessToken}` };
}

describe('Watchers API & Swagger (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const createdEmails = new Set<string>();

  async function registerTestUser(prefix: string): Promise<TestUser> {
    const email = `${prefix}-${randomUUID()}@example.local`;
    createdEmails.add(email);

    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: DEFAULT_PASSWORD })
      .expect(201);

    const payload = response.body as AuthResponse;
    return {
      id: payload.user.id,
      email: payload.user.email,
      accessToken: payload.accessToken,
    };
  }

  async function createWatcher(
    user: TestUser,
    body: Record<string, unknown>,
  ): Promise<Watcher> {
    const response = await request(app.getHttpServer())
      .post('/api/watchers')
      .set(bearerHeader(user.accessToken))
      .send(body)
      .expect(201);

    return expectValidWatcherShape(response.body);
  }

  async function cleanupCreatedUsers(): Promise<void> {
    if (createdEmails.size === 0) {
      return;
    }
    const emails = Array.from(createdEmails);
    createdEmails.clear();
    await prisma.user.deleteMany({
      where: { email: { in: emails } },
    });
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SWAGGER_ENABLED = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<INestApplication<App>>();
    configureApp(app);
    setupSwagger(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await cleanupCreatedUsers();
  });

  afterAll(async () => {
    try {
      await cleanupCreatedUsers();
      if (app) {
        await app.close();
      }
    } finally {
      if (ORIGINAL_NODE_ENV === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = ORIGINAL_NODE_ENV;
      }

      if (ORIGINAL_SWAGGER_ENABLED === undefined) {
        delete process.env.SWAGGER_ENABLED;
      } else {
        process.env.SWAGGER_ENABLED = ORIGINAL_SWAGGER_ENABLED;
      }
    }
  });

  describe('Authentication & UUID validation (REQ-WATCHERS-02)', () => {
    it('rejects unauthenticated and invalid-token requests across all 5 endpoints with 401', async () => {
      const targetId = randomUUID();
      const server = app.getHttpServer();

      const requests = [
        () => request(server).get('/api/watchers'),
        () =>
          request(server)
            .post('/api/watchers')
            .send({ name: 'Test', platform: 'OLX', query: 'iphone' }),
        () => request(server).get(`/api/watchers/${targetId}`),
        () =>
          request(server)
            .patch(`/api/watchers/${targetId}`)
            .send({ isActive: false }),
        () => request(server).delete(`/api/watchers/${targetId}`),
      ];

      for (const makeReq of requests) {
        await makeReq().expect(401);
        await makeReq()
          .set('Authorization', 'Bearer invalid.jwt.token')
          .expect(401);
      }
    });

    it('rejects invalid UUID path parameters with 400 Bad Request', async () => {
      const user = await registerTestUser('watchers-uuid');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      for (const invalidId of ['not-a-uuid', '123', 'xyz']) {
        await request(server)
          .get(`/api/watchers/${invalidId}`)
          .set(auth)
          .expect(400);
        await request(server)
          .patch(`/api/watchers/${invalidId}`)
          .set(auth)
          .send({ isActive: false })
          .expect(400);
        await request(server)
          .delete(`/api/watchers/${invalidId}`)
          .set(auth)
          .expect(400);
      }
    });

    it('rejects attempts to pass userId or unknown fields in POST and PATCH payloads', async () => {
      const userA = await registerTestUser('watchers-userid-a');
      const userB = await registerTestUser('watchers-userid-b');
      const watcherA = await createWatcher(userA, {
        name: 'iPhone 13',
        platform: 'OLX',
        query: 'iphone 13',
      });

      await request(app.getHttpServer())
        .post('/api/watchers')
        .set(bearerHeader(userA.accessToken))
        .send({
          name: 'Spoofed',
          platform: 'OLX',
          query: 'iphone 13',
          userId: userB.id,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/watchers')
        .set(bearerHeader(userA.accessToken))
        .send({
          name: 'Unknown',
          platform: 'OLX',
          query: 'iphone 13',
          extraField: 'nope',
        })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/watchers/${watcherA.id}`)
        .set(bearerHeader(userA.accessToken))
        .send({ userId: userB.id })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/watchers/${watcherA.id}`)
        .set(bearerHeader(userA.accessToken))
        .send({ unknownProp: true })
        .expect(400);

      const persisted = await prisma.watcher.findUnique({
        where: { id: watcherA.id },
      });
      expect(persisted?.userId).toBe(userA.id);
      expect(persisted?.name).toBe('iPhone 13');

      const countB = await prisma.watcher.count({
        where: { userId: userB.id },
      });
      expect(countB).toBe(0);
    });
  });

  describe('Full CRUD lifecycle, defaults & validation (REQ-WATCHERS-03..07)', () => {
    it('supports POST -> GET list -> GET :id -> PATCH -> DELETE (204) -> GET (404)', async () => {
      const user = await registerTestUser('watchers-crud');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      // Initially empty list
      const emptyList = await request(server)
        .get('/api/watchers')
        .set(auth)
        .expect(200);
      expect(emptyList.body).toEqual([]);

      // Create OLX watcher in query mode with whitespace trimming and AI defaults
      const created = await createWatcher(user, {
        name: '  iPhone 13  ',
        platform: 'OLX',
        query: '  iphone 13 128gb ',
        minPrice: 1200,
        maxPrice: 2200,
      });

      expect(created).toMatchObject({
        name: 'iPhone 13',
        platform: 'OLX',
        query: 'iphone 13 128gb',
        searchUrl: null,
        minPrice: 1200,
        maxPrice: 2200,
        aiRequirements: null,
        aiMatchThreshold: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
        aiReviewThreshold: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
        aiAnalyzeImages: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
        isActive: WATCHER_DEFAULT_IS_ACTIVE,
      });

      // Read from list
      const listResponse = await request(server)
        .get('/api/watchers')
        .set(auth)
        .expect(200);
      expect(Array.isArray(listResponse.body)).toBe(true);
      expect(listResponse.body).toHaveLength(1);
      expect(expectValidWatcherShape(listResponse.body[0])).toEqual(created);

      // Read single watcher
      const detailResponse = await request(server)
        .get(`/api/watchers/${created.id}`)
        .set(auth)
        .expect(200);
      expect(expectValidWatcherShape(detailResponse.body)).toEqual(created);

      // Empty PATCH returns 200 unchanged
      const unchangedResponse = await request(server)
        .patch(`/api/watchers/${created.id}`)
        .set(auth)
        .send({})
        .expect(200);
      expect(expectValidWatcherShape(unchangedResponse.body)).toMatchObject({
        id: created.id,
        name: 'iPhone 13',
        query: 'iphone 13 128gb',
        minPrice: 1200,
        maxPrice: 2200,
        isActive: true,
      });

      // Quick toggle isActive preserves other fields
      const pausedResponse = await request(server)
        .patch(`/api/watchers/${created.id}`)
        .set(auth)
        .send({ isActive: false })
        .expect(200);
      expect(expectValidWatcherShape(pausedResponse.body)).toMatchObject({
        id: created.id,
        isActive: false,
        query: 'iphone 13 128gb',
        minPrice: 1200,
        maxPrice: 2200,
        aiMatchThreshold: 75,
        aiReviewThreshold: 45,
      });

      // Switch from query mode to searchUrl mode with explicit nulls
      const switchedToUrlResponse = await request(server)
        .patch(`/api/watchers/${created.id}`)
        .set(auth)
        .send({
          query: null,
          minPrice: null,
          maxPrice: null,
          searchUrl: 'https://www.olx.pl/oferty/q-iphone-13/',
          aiRequirements: 'Battery above 85%',
          aiMatchThreshold: 85,
          aiReviewThreshold: 55,
          aiAnalyzeImages: true,
        })
        .expect(200);
      expect(expectValidWatcherShape(switchedToUrlResponse.body)).toMatchObject(
        {
          id: created.id,
          platform: 'OLX',
          query: null,
          minPrice: null,
          maxPrice: null,
          searchUrl: 'https://www.olx.pl/oferty/q-iphone-13/',
          aiRequirements: 'Battery above 85%',
          aiMatchThreshold: 85,
          aiReviewThreshold: 55,
          aiAnalyzeImages: true,
          isActive: false,
        },
      );

      // Switch back to query mode with explicit searchUrl: null
      const switchedToQueryResponse = await request(server)
        .patch(`/api/watchers/${created.id}`)
        .set(auth)
        .send({
          searchUrl: null,
          query: 'iphone 13 pro',
          minPrice: 1800,
          aiRequirements: '   ',
        })
        .expect(200);
      expect(
        expectValidWatcherShape(switchedToQueryResponse.body),
      ).toMatchObject({
        id: created.id,
        query: 'iphone 13 pro',
        searchUrl: null,
        minPrice: 1800,
        maxPrice: null,
        aiRequirements: null,
      });

      // Delete watcher -> 204 No Content with empty body
      const deleteResponse = await request(server)
        .delete(`/api/watchers/${created.id}`)
        .set(auth)
        .expect(204);
      expect(deleteResponse.text).toBe('');

      // Subsequent GET returns 404
      await request(server)
        .get(`/api/watchers/${created.id}`)
        .set(auth)
        .expect(404);
    });

    it('creates a VINTED watcher in searchUrl mode with custom AI config and normalizes whitespace aiRequirements', async () => {
      const user = await registerTestUser('watchers-vinted');

      const created = await createWatcher(user, {
        name: 'Winter jacket',
        platform: 'VINTED',
        searchUrl: 'https://www.vinted.pl/catalog?search_text=jacket',
        aiRequirements: 'Very good condition, size M',
        aiMatchThreshold: 80,
        aiReviewThreshold: 50,
        aiAnalyzeImages: true,
      });

      expect(created).toMatchObject({
        name: 'Winter jacket',
        platform: 'VINTED',
        query: null,
        minPrice: null,
        maxPrice: null,
        searchUrl: 'https://www.vinted.pl/catalog?search_text=jacket',
        aiRequirements: 'Very good condition, size M',
        aiMatchThreshold: 80,
        aiReviewThreshold: 50,
        aiAnalyzeImages: true,
        isActive: true,
      });

      const normalized = await createWatcher(user, {
        name: 'Whitespace AI',
        platform: 'OLX',
        query: 'rower',
        aiRequirements: '   ',
      });
      expect(normalized.aiRequirements).toBeNull();
    });

    it('filters by platform and isActive, rejects invalid query params, and sorts by createdAt DESC, id DESC', async () => {
      const user = await registerTestUser('watchers-filter');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      const olxActive = await createWatcher(user, {
        name: 'OLX active',
        platform: 'OLX',
        query: 'bike',
        isActive: true,
      });
      const olxPaused = await createWatcher(user, {
        name: 'OLX paused',
        platform: 'OLX',
        query: 'helmet',
        isActive: false,
      });
      const vintedActive = await createWatcher(user, {
        name: 'Vinted active',
        platform: 'VINTED',
        searchUrl: 'https://www.vinted.pl/catalog?search_text=coat',
        isActive: true,
      });

      // Set deterministic timestamps where two rows tie on createdAt to verify id DESC tie-breaker
      const olderTime = new Date('2026-12-01T10:00:00.000Z');
      const tieTime = new Date('2026-12-02T10:00:00.000Z');

      await prisma.watcher.update({
        where: { id: olxActive.id },
        data: { createdAt: olderTime },
      });
      await prisma.watcher.update({
        where: { id: olxPaused.id },
        data: { createdAt: tieTime },
      });
      await prisma.watcher.update({
        where: { id: vintedActive.id },
        data: { createdAt: tieTime },
      });

      const expectedTieOrder = [olxPaused.id, vintedActive.id].sort((a, b) =>
        b.localeCompare(a),
      );

      const allResponse = await request(server)
        .get('/api/watchers')
        .set(auth)
        .expect(200);
      expect((allResponse.body as Watcher[]).map((w) => w.id)).toEqual([
        ...expectedTieOrder,
        olxActive.id,
      ]);

      const olxOnly = await request(server)
        .get('/api/watchers?platform=OLX')
        .set(auth)
        .expect(200);
      expect((olxOnly.body as Watcher[]).map((w) => w.id)).toEqual([
        olxPaused.id,
        olxActive.id,
      ]);

      const activeOnly = await request(server)
        .get('/api/watchers?isActive=true')
        .set(auth)
        .expect(200);
      expect((activeOnly.body as Watcher[]).map((w) => w.id)).toEqual([
        vintedActive.id,
        olxActive.id,
      ]);

      const pausedOnly = await request(server)
        .get('/api/watchers?isActive=false')
        .set(auth)
        .expect(200);
      expect((pausedOnly.body as Watcher[]).map((w) => w.id)).toEqual([
        olxPaused.id,
      ]);

      const combined = await request(server)
        .get('/api/watchers?platform=OLX&isActive=true')
        .set(auth)
        .expect(200);
      expect((combined.body as Watcher[]).map((w) => w.id)).toEqual([
        olxActive.id,
      ]);

      const emptyFiltered = await request(server)
        .get('/api/watchers?platform=VINTED&isActive=false')
        .set(auth)
        .expect(200);
      expect(emptyFiltered.body).toEqual([]);

      for (const badQuery of [
        'platform=ALLEGRO',
        'isActive=maybe',
        'isActive=1',
        'isActive=0',
        'unknown=1',
      ]) {
        await request(server)
          .get(`/api/watchers?${badQuery}`)
          .set(auth)
          .expect(400);
      }
    });

    it('rejects invalid POST payloads with 400 Bad Request', async () => {
      const user = await registerTestUser('watchers-post-invalid');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      const invalidPayloads: Array<{
        label: string;
        body: Record<string, unknown>;
      }> = [
        {
          label: 'missing search mode',
          body: { name: 'No mode', platform: 'OLX' },
        },
        {
          label: 'both search modes provided',
          body: {
            name: 'Both modes',
            platform: 'OLX',
            query: 'iphone',
            searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
          },
        },
        {
          label: 'minPrice > maxPrice',
          body: {
            name: 'Bad range',
            platform: 'OLX',
            query: 'iphone',
            minPrice: 500,
            maxPrice: 300,
          },
        },
        {
          label: 'negative minPrice',
          body: {
            name: 'Negative price',
            platform: 'OLX',
            query: 'iphone',
            minPrice: -10,
          },
        },
        {
          label: 'non-integer maxPrice',
          body: {
            name: 'Float price',
            platform: 'OLX',
            query: 'iphone',
            maxPrice: 120.5,
          },
        },
        {
          label: 'maxPrice provided with searchUrl',
          body: {
            name: 'URL with price',
            platform: 'OLX',
            searchUrl: 'https://www.olx.pl/oferty/q-bike/',
            maxPrice: 1500,
          },
        },
        {
          label: 'minPrice provided with searchUrl',
          body: {
            name: 'URL with minPrice',
            platform: 'VINTED',
            searchUrl: 'https://www.vinted.pl/catalog?search_text=coat',
            minPrice: 100,
          },
        },
        {
          label: 'mismatched platform host',
          body: {
            name: 'Wrong host',
            platform: 'OLX',
            searchUrl: 'https://www.vinted.pl/catalog',
          },
        },
        {
          label: 'insecure http protocol',
          body: {
            name: 'HTTP URL',
            platform: 'OLX',
            searchUrl: 'http://www.olx.pl/oferty/',
          },
        },
        {
          label: 'spoofed domain suffix',
          body: {
            name: 'Spoofed host',
            platform: 'OLX',
            searchUrl: 'https://olx.pl.evil.com/oferty/',
          },
        },
        {
          label: 'credentials embedded in searchUrl',
          body: {
            name: 'Creds URL',
            platform: 'OLX',
            searchUrl: 'https://user:pass@www.olx.pl/oferty/',
          },
        },
        {
          label: 'aiMatchThreshold below default aiReviewThreshold (45)',
          body: {
            name: 'Below default review',
            platform: 'OLX',
            query: 'iphone',
            aiMatchThreshold: 40,
          },
        },
        {
          label: 'aiReviewThreshold above aiMatchThreshold',
          body: {
            name: 'Thresholds reversed',
            platform: 'OLX',
            query: 'iphone',
            aiMatchThreshold: 50,
            aiReviewThreshold: 70,
          },
        },
        {
          label: 'aiMatchThreshold out of range',
          body: {
            name: 'Threshold > 100',
            platform: 'OLX',
            query: 'iphone',
            aiMatchThreshold: 101,
          },
        },
        {
          label: 'aiReviewThreshold negative',
          body: {
            name: 'Threshold < 0',
            platform: 'OLX',
            query: 'iphone',
            aiReviewThreshold: -1,
          },
        },
      ];

      for (const { label, body } of invalidPayloads) {
        const res = await request(server)
          .post('/api/watchers')
          .set(auth)
          .send(body);
        expect({ label, status: res.status }).toEqual({ label, status: 400 });
      }

      const persistedCount = await prisma.watcher.count({
        where: { userId: user.id },
      });
      expect(persistedCount).toBe(0);
    });

    it('rejects incomplete mode switches and invalid resulting states in PATCH without altering DB', async () => {
      const user = await registerTestUser('watchers-patch-invalid');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      const queryWatcher = await createWatcher(user, {
        name: 'Query watcher',
        platform: 'OLX',
        query: 'iphone',
        minPrice: 1000,
        maxPrice: 2000,
      });

      const urlWatcher = await createWatcher(user, {
        name: 'URL watcher',
        platform: 'OLX',
        searchUrl: 'https://www.olx.pl/oferty/q-bike/',
      });

      const invalidQueryPatches: Array<{
        label: string;
        body: Record<string, unknown>;
      }> = [
        {
          label: 'set searchUrl without clearing query/prices',
          body: { searchUrl: 'https://www.olx.pl/oferty/q-iphone/' },
        },
        {
          label: 'set minPrice above existing maxPrice',
          body: { minPrice: 2500 },
        },
        {
          label: 'clear query leaving no mode',
          body: { query: null },
        },
        {
          label: 'raise aiReviewThreshold above existing 75',
          body: { aiReviewThreshold: 80 },
        },
        {
          label: 'lower aiMatchThreshold below existing 45',
          body: { aiMatchThreshold: 40 },
        },
        {
          label: 'null for non-nullable name',
          body: { name: null },
        },
        {
          label: 'null for non-nullable isActive',
          body: { isActive: null },
        },
      ];

      for (const { label, body } of invalidQueryPatches) {
        const res = await request(server)
          .patch(`/api/watchers/${queryWatcher.id}`)
          .set(auth)
          .send(body);
        expect({ label, status: res.status }).toEqual({ label, status: 400 });
      }

      const persistedQuery = await prisma.watcher.findUnique({
        where: { id: queryWatcher.id },
      });
      expect(persistedQuery).toMatchObject({
        name: 'Query watcher',
        query: 'iphone',
        searchUrl: null,
        minPrice: 1000,
        maxPrice: 2000,
        aiMatchThreshold: 75,
        aiReviewThreshold: 45,
        isActive: true,
      });

      // Platform change without updating OLX searchUrl must fail
      await request(server)
        .patch(`/api/watchers/${urlWatcher.id}`)
        .set(auth)
        .send({ platform: 'VINTED' })
        .expect(400);

      const persistedUrl = await prisma.watcher.findUnique({
        where: { id: urlWatcher.id },
      });
      expect(persistedUrl?.platform).toBe('OLX');
      expect(persistedUrl?.searchUrl).toBe('https://www.olx.pl/oferty/q-bike/');
    });
  });

  describe('Multi-tenant isolation (REQ-WATCHERS-02, REQ-WATCHERS-04)', () => {
    it('isolates lists and returns identical 404 responses for another user watcher vs non-existent UUID', async () => {
      const userA = await registerTestUser('watchers-iso-a');
      const userB = await registerTestUser('watchers-iso-b');
      const server = app.getHttpServer();

      const watcherA1 = await createWatcher(userA, {
        name: 'A OLX active',
        platform: 'OLX',
        query: 'iphone',
        isActive: true,
      });
      const watcherA2 = await createWatcher(userA, {
        name: 'A Vinted paused',
        platform: 'VINTED',
        searchUrl: 'https://www.vinted.pl/catalog?search_text=jacket',
        isActive: false,
      });
      const watcherB1 = await createWatcher(userB, {
        name: 'B OLX active',
        platform: 'OLX',
        query: 'macbook',
        isActive: true,
      });

      // List isolation
      const listA = await request(server)
        .get('/api/watchers')
        .set(bearerHeader(userA.accessToken))
        .expect(200);
      const idsA = (listA.body as Watcher[]).map((w) => w.id).sort();
      expect(idsA).toEqual([watcherA1.id, watcherA2.id].sort());
      expect(idsA).not.toContain(watcherB1.id);

      const listB = await request(server)
        .get('/api/watchers')
        .set(bearerHeader(userB.accessToken))
        .expect(200);
      expect((listB.body as Watcher[]).map((w) => w.id)).toEqual([
        watcherB1.id,
      ]);

      // Compare 404 response shape between foreign ID and non-existent UUID
      const missingId = randomUUID();
      const missingGet = await request(server)
        .get(`/api/watchers/${missingId}`)
        .set(bearerHeader(userB.accessToken))
        .expect(404);
      const foreignGet = await request(server)
        .get(`/api/watchers/${watcherA1.id}`)
        .set(bearerHeader(userB.accessToken))
        .expect(404);
      expect(foreignGet.body).toEqual(missingGet.body);

      const missingPatch = await request(server)
        .patch(`/api/watchers/${missingId}`)
        .set(bearerHeader(userB.accessToken))
        .send({ name: 'Hijacked', isActive: false })
        .expect(404);
      const foreignPatch = await request(server)
        .patch(`/api/watchers/${watcherA1.id}`)
        .set(bearerHeader(userB.accessToken))
        .send({ name: 'Hijacked', isActive: false })
        .expect(404);
      expect(foreignPatch.body).toEqual(missingPatch.body);

      const missingDelete = await request(server)
        .delete(`/api/watchers/${missingId}`)
        .set(bearerHeader(userB.accessToken))
        .expect(404);
      const foreignDelete = await request(server)
        .delete(`/api/watchers/${watcherA1.id}`)
        .set(bearerHeader(userB.accessToken))
        .expect(404);
      expect(foreignDelete.body).toEqual(missingDelete.body);

      // Verify watcherA1 remains completely unmodified in PostgreSQL
      const persistedA1 = await prisma.watcher.findUnique({
        where: { id: watcherA1.id },
      });
      expect(persistedA1).toMatchObject({
        id: watcherA1.id,
        userId: userA.id,
        name: 'A OLX active',
        platform: 'OLX',
        query: 'iphone',
        isActive: true,
      });
    });
  });

  describe('Swagger / OpenAPI contract (REQ-WATCHERS-08)', () => {
    it('documents watchers tag, all 5 CRUD operations, bearer security, status codes, and English-only descriptions', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200)
        .expect('content-type', /application\/json/i);

      const doc = response.body as OpenApiDocument;

      // Tag check
      const watchersTag = doc.tags?.find((tag) => tag.name === 'watchers');
      expect(watchersTag).toBeDefined();
      expect(watchersTag?.description?.length).toBeGreaterThan(10);

      // Paths and operations
      const collection = doc.paths['/api/watchers'];
      const item = doc.paths['/api/watchers/{id}'];
      expect(collection).toBeDefined();
      expect(item).toBeDefined();

      const operationExpectations: Array<{
        label: string;
        op: OpenApiOperationObject | undefined;
        expectedCodes: string[];
      }> = [
        {
          label: 'GET /api/watchers',
          op: collection?.get,
          expectedCodes: ['200', '400', '401'],
        },
        {
          label: 'POST /api/watchers',
          op: collection?.post,
          expectedCodes: ['201', '400', '401'],
        },
        {
          label: 'GET /api/watchers/{id}',
          op: item?.get,
          expectedCodes: ['200', '400', '401', '404'],
        },
        {
          label: 'PATCH /api/watchers/{id}',
          op: item?.patch,
          expectedCodes: ['200', '400', '401', '404'],
        },
        {
          label: 'DELETE /api/watchers/{id}',
          op: item?.delete,
          expectedCodes: ['204', '400', '401', '404'],
        },
      ];

      const stringsToAudit: string[] = [];
      if (watchersTag?.description) {
        stringsToAudit.push(watchersTag.description);
      }

      for (const { label, op, expectedCodes } of operationExpectations) {
        expect({ label, defined: Boolean(op) }).toEqual({
          label,
          defined: true,
        });
        expect(op?.tags).toContain('watchers');
        expect(op?.security).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ [SWAGGER_BEARER_SECURITY_NAME]: [] }),
          ]),
        );

        for (const code of expectedCodes) {
          expect({
            label,
            code,
            defined: Boolean(op?.responses?.[code]),
          }).toEqual({
            label,
            code,
            defined: true,
          });
        }

        collectStrings(op, stringsToAudit);
      }

      // Verify watcher DTO schemas are present and English-only
      const schemas = doc.components?.schemas ?? {};
      for (const schemaName of [
        'CreateWatcherDto',
        'UpdateWatcherDto',
        'WatcherResponseDto',
      ]) {
        const schema = schemas[schemaName];
        expect({ schemaName, defined: Boolean(schema) }).toEqual({
          schemaName,
          defined: true,
        });
        collectStrings(schema, stringsToAudit);
      }

      // Ensure userId is never exposed in watcher DTO schemas
      for (const schemaName of [
        'CreateWatcherDto',
        'UpdateWatcherDto',
        'WatcherResponseDto',
      ]) {
        const props = (schemas[schemaName]?.properties ?? {}) as Record<
          string,
          unknown
        >;
        expect(props).not.toHaveProperty('userId');
      }

      for (const text of stringsToAudit) {
        expect({
          text,
          hasPolishDiacritics: POLISH_DIACRITICS_REGEX.test(text),
        }).toEqual({ text, hasPolishDiacritics: false });
        expect({ text, hasPolishWords: POLISH_WORDS_REGEX.test(text) }).toEqual(
          { text, hasPolishWords: false },
        );
      }
    });

    it('provides valid, non-conflicting Swagger requestBody examples and DTO schema examples (RV1-QA-01)', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200);
      const doc = response.body as OpenApiDocument;

      const expectNoConflictingSearchMode = (
        label: string,
        payload: Record<string, unknown>,
      ): void => {
        const hasQuery = payload.query !== undefined && payload.query !== null;
        const hasSearchUrl =
          payload.searchUrl !== undefined && payload.searchUrl !== null;
        const hasPriceBound =
          (payload.minPrice !== undefined && payload.minPrice !== null) ||
          (payload.maxPrice !== undefined && payload.maxPrice !== null);

        expect({
          label,
          conflictingModes: hasQuery && hasSearchUrl,
        }).toEqual({
          label,
          conflictingModes: false,
        });
        expect({
          label,
          priceWithSearchUrl: hasSearchUrl && hasPriceBound,
        }).toEqual({
          label,
          priceWithSearchUrl: false,
        });
      };

      // 1. Default schema examples for CreateWatcherDto & WatcherResponseDto
      const schemas = doc.components?.schemas ?? {};
      for (const schemaName of ['CreateWatcherDto', 'WatcherResponseDto']) {
        const props = (schemas[schemaName]?.properties ?? {}) as Record<
          string,
          { example?: unknown }
        >;
        expect(props.searchUrl?.example).toBeNull();
        expect(props.query?.example).toBeTruthy();
        expect(typeof props.minPrice?.example).toBe('number');
        expect(typeof props.maxPrice?.example).toBe('number');
      }

      // 2. POST /api/watchers requestBody examples exist, are consistent, and return 201 via HTTP
      const postExamples =
        doc.paths['/api/watchers']?.post?.requestBody?.content?.[
          'application/json'
        ]?.examples;
      expect(postExamples).toBeDefined();
      expect(Object.keys(postExamples ?? {}).sort()).toEqual([
        'keywordMode',
        'searchUrlMode',
      ]);

      const user = await registerTestUser('watchers-swagger-examples');
      const auth = bearerHeader(user.accessToken);
      const server = app.getHttpServer();

      let keywordWatcherId = '';
      for (const [exampleName, exampleObj] of Object.entries(
        postExamples ?? {},
      )) {
        const payload = exampleObj.value;
        expect(payload).toBeDefined();
        expectNoConflictingSearchMode(
          `POST examples.${exampleName}`,
          payload as Record<string, unknown>,
        );

        const createdRes = await request(server)
          .post('/api/watchers')
          .set(auth)
          .send(payload as Record<string, unknown>)
          .expect(201);

        const created = expectValidWatcherShape(createdRes.body);
        if (exampleName === 'keywordMode') {
          keywordWatcherId = created.id;
        }
      }
      expect(keywordWatcherId).toMatch(UUID_REGEX);

      // 3. PATCH /api/watchers/{id} requestBody examples exist, are consistent, and return 200 via HTTP
      const patchExamples =
        doc.paths['/api/watchers/{id}']?.patch?.requestBody?.content?.[
          'application/json'
        ]?.examples;
      expect(patchExamples).toBeDefined();
      expect(Object.keys(patchExamples ?? {}).sort()).toEqual([
        'switchToSearchUrlMode',
        'toggleActive',
      ]);

      for (const [exampleName, exampleObj] of Object.entries(
        patchExamples ?? {},
      )) {
        const payload = exampleObj.value;
        expect(payload).toBeDefined();
        expectNoConflictingSearchMode(
          `PATCH examples.${exampleName}`,
          payload as Record<string, unknown>,
        );

        const updatedRes = await request(server)
          .patch(`/api/watchers/${keywordWatcherId}`)
          .set(auth)
          .send(payload as Record<string, unknown>)
          .expect(200);

        expectValidWatcherShape(updatedRes.body);
      }
    });
  });
});

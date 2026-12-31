import { INestApplication } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  SWAGGER_BEARER_SECURITY_NAME,
  SWAGGER_COOKIE_SECURITY_NAME,
  SWAGGER_TITLE,
  SWAGGER_VERSION,
} from '../src/swagger.config';

interface OpenApiHeaderObject {
  description?: string;
  schema?: {
    type?: string;
    example?: string;
  };
}

interface OpenApiMediaTypeObject {
  schema?: Record<string, unknown>;
  example?: Record<string, unknown>;
}

interface OpenApiResponseObject {
  description?: string;
  headers?: Record<string, OpenApiHeaderObject>;
  content?: Record<string, OpenApiMediaTypeObject>;
}

interface OpenApiOperationObject {
  tags?: string[];
  summary?: string;
  description?: string;
  requestBody?: Record<string, unknown>;
  responses?: Record<string, OpenApiResponseObject>;
  security?: Array<Record<string, string[]>>;
}

interface OpenApiSchemaObject {
  type?: string;
  required?: string[];
  properties?: Record<string, Record<string, unknown>>;
}

interface OpenApiSecuritySchemeObject {
  type?: string;
  scheme?: string;
  bearerFormat?: string;
  in?: string;
  name?: string;
  description?: string;
}

interface OpenApiDocument {
  openapi: string;
  info: {
    title: string;
    version: string;
    description?: string;
  };
  servers?: Array<{ url: string }>;
  paths: Record<string, Record<string, OpenApiOperationObject>>;
  components?: {
    schemas?: Record<string, OpenApiSchemaObject>;
    securitySchemes?: Record<string, OpenApiSecuritySchemeObject>;
  };
}

const EXPECTED_PATHS = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
  '/api/auth/refresh',
  '/api/auth/register',
  '/api/health',
  '/api/health/ready',
  '/api/watchers',
  '/api/watchers/{id}',
];

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
const ORIGINAL_SWAGGER_ENABLED = process.env.SWAGGER_ENABLED;

function restoreEnv(): void {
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

interface SwaggerTestApp {
  app: INestApplication<App>;
  getEnvValue: (key: string) => string | undefined;
}

async function createSwaggerApp(envOverrides: {
  NODE_ENV?: string | undefined;
  SWAGGER_ENABLED?: string | undefined;
}): Promise<SwaggerTestApp> {
  if ('NODE_ENV' in envOverrides) {
    if (envOverrides.NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = envOverrides.NODE_ENV;
    }
  }

  if ('SWAGGER_ENABLED' in envOverrides) {
    if (envOverrides.SWAGGER_ENABLED === undefined) {
      // Set empty string instead of deleting so dotenv in ConfigModule.forRoot
      // does not re-populate SWAGGER_ENABLED=true from a local .env file.
      process.env.SWAGGER_ENABLED = '';
    } else {
      process.env.SWAGGER_ENABLED = envOverrides.SWAGGER_ENABLED;
    }
  }

  let app!: INestApplication<App>;
  let getEnvValue!: (key: string) => string | undefined;

  await jest.isolateModulesAsync(async () => {
    const [
      { ConfigService: IsolatedConfigService },
      { Test: IsolatedTest },
      { AppModule: IsolatedAppModule },
      { configureApp: isolatedConfigureApp },
      { setupSwagger: isolatedSetupSwagger },
    ] = await Promise.all([
      import('@nestjs/config'),
      import('@nestjs/testing'),
      import('../src/app.module'),
      import('../src/configure-app'),
      import('../src/swagger'),
    ]);

    const moduleFixture: TestingModule = await IsolatedTest.createTestingModule(
      {
        imports: [IsolatedAppModule],
      },
    ).compile();

    app = moduleFixture.createNestApplication<INestApplication<App>>();
    isolatedConfigureApp(app);
    isolatedSetupSwagger(app);
    await app.init();

    const configService = app.get(IsolatedConfigService);
    getEnvValue = (key: string) => configService.get<string>(key);
  });

  return { app, getEnvValue };
}

describe('Swagger / OpenAPI API (e2e)', () => {
  describe('enabled in default/development mode', () => {
    let app: INestApplication<App> | undefined;
    let getEnvValue: (key: string) => string | undefined;
    let document: OpenApiDocument;
    let rawJson: string;

    const getApp = (): INestApplication<App> => {
      if (!app) {
        throw new Error('Swagger test app was not initialized');
      }
      return app;
    };

    beforeAll(async () => {
      const ctx = await createSwaggerApp({
        NODE_ENV: 'development',
        SWAGGER_ENABLED: undefined,
      });
      app = ctx.app;
      getEnvValue = ctx.getEnvValue;

      const response = await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200)
        .expect('content-type', /application\/json/i);

      rawJson = response.text;
      document = response.body as OpenApiDocument;
    });

    afterAll(async () => {
      try {
        if (app) {
          await app.close();
        }
      } finally {
        restoreEnv();
      }
    });

    it('serves Swagger UI at /api/docs and OpenAPI JSON at /api/docs-json (REQ-DOCS-01)', async () => {
      const uiResponse = await request(getApp().getHttpServer())
        .get('/api/docs')
        .redirects(1)
        .expect(200)
        .expect('content-type', /text\/html/i);

      expect(uiResponse.text.toLowerCase()).toContain('swagger');
      expect(rawJson.length).toBeGreaterThan(0);
    });

    it('exposes a valid OpenAPI 3.x document with all 9 paths and no /api/api/ duplication (REQ-DOCS-01)', () => {
      expect(document.openapi).toMatch(/^3\./);
      expect(document.info.title).toBe(SWAGGER_TITLE);
      expect(document.info.version).toBe(SWAGGER_VERSION);
      expect(document.info.description).toContain('Alert Cenowy');
      expect(document.info.description).toContain('HttpOnly');
      expect(document.info.description).toContain('SameSite=Strict');
      expect(document.info.description).toContain('/api/auth');
      expect(document.info.description).toContain('AUTH_COOKIE_SECURE=false');
      expect(document.components).toBeDefined();

      const paths = Object.keys(document.paths).sort();
      expect(paths).toEqual(EXPECTED_PATHS);
      expect(paths).toHaveLength(9);

      for (const path of paths) {
        expect(path).not.toContain('/api/api/');
      }
      expect(rawJson).not.toContain('/api/api/');

      for (const server of document.servers ?? []) {
        expect(server.url).not.toBe('/api');
      }
    });

    it('registers bearer and refresh_token security schemes accurately (REQ-DOCS-05, REQ-DOCS-06)', () => {
      const schemes = document.components?.securitySchemes;
      expect(schemes).toBeDefined();

      const bearer = schemes?.[SWAGGER_BEARER_SECURITY_NAME];
      expect(bearer).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      });

      const cookie = schemes?.[SWAGGER_COOKIE_SECURITY_NAME];
      expect(cookie).toMatchObject({
        type: 'apiKey',
        in: 'cookie',
        name: 'refresh_token',
      });
      expect(cookie?.description).toContain('HttpOnly');
      expect(cookie?.description).toContain('SameSite=Strict');
      expect(cookie?.description).toContain('/api/auth');
    });

    it('documents public health endpoints under tag health with 200 and 503 responses (REQ-DOCS-03)', () => {
      const healthGet = document.paths['/api/health']?.get;
      expect(healthGet).toBeDefined();
      expect(healthGet?.tags).toContain('health');
      expect(healthGet?.security).toBeUndefined();
      expect(healthGet?.responses?.['200']).toBeDefined();

      const readyGet = document.paths['/api/health/ready']?.get;
      expect(readyGet).toBeDefined();
      expect(readyGet?.tags).toContain('health');
      expect(readyGet?.security).toBeUndefined();
      expect(readyGet?.responses?.['200']).toBeDefined();
      expect(readyGet?.responses?.['503']).toBeDefined();

      const healthSchema = document.components?.schemas?.HealthResponseDto;
      expect(Object.keys(healthSchema?.properties ?? {}).sort()).toEqual([
        'service',
        'status',
        'timestamp',
        'uptimeSeconds',
      ]);

      const readinessSchema =
        document.components?.schemas?.ReadinessResponseDto;
      expect(Object.keys(readinessSchema?.properties ?? {}).sort()).toEqual([
        'database',
        'service',
        'status',
        'timestamp',
      ]);
    });

    it('documents all 5 auth endpoints, requestBody rules, cookies, and security requirements (REQ-DOCS-04, REQ-DOCS-05, REQ-DOCS-06)', () => {
      const registerOp = document.paths['/api/auth/register']?.post;
      expect(registerOp).toBeDefined();
      expect(registerOp?.tags).toContain('auth');
      expect(registerOp?.security).toBeUndefined();
      expect(registerOp?.requestBody).toBeDefined();
      expect(registerOp?.responses?.['201']).toBeDefined();
      expect(registerOp?.responses?.['400']).toBeDefined();
      expect(registerOp?.responses?.['409']).toBeDefined();
      expect(
        registerOp?.responses?.['201']?.headers?.['Set-Cookie'],
      ).toBeDefined();

      const loginOp = document.paths['/api/auth/login']?.post;
      expect(loginOp).toBeDefined();
      expect(loginOp?.tags).toContain('auth');
      expect(loginOp?.security).toBeUndefined();
      expect(loginOp?.requestBody).toBeDefined();
      expect(loginOp?.responses?.['200']).toBeDefined();
      expect(loginOp?.responses?.['400']).toBeDefined();
      expect(loginOp?.responses?.['401']).toBeDefined();
      expect(
        loginOp?.responses?.['200']?.headers?.['Set-Cookie'],
      ).toBeDefined();

      const refreshOp = document.paths['/api/auth/refresh']?.post;
      expect(refreshOp).toBeDefined();
      expect(refreshOp?.tags).toContain('auth');
      expect(refreshOp?.requestBody).toBeUndefined();
      expect(refreshOp?.responses?.['200']).toBeDefined();
      expect(refreshOp?.responses?.['401']).toBeDefined();
      expect(
        refreshOp?.responses?.['200']?.headers?.['Set-Cookie'],
      ).toBeDefined();
      expect(
        refreshOp?.responses?.['401']?.headers?.['Set-Cookie'],
      ).toBeDefined();
      expect(refreshOp?.security).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ [SWAGGER_COOKIE_SECURITY_NAME]: [] }),
        ]),
      );

      const logoutOp = document.paths['/api/auth/logout']?.post;
      expect(logoutOp).toBeDefined();
      expect(logoutOp?.tags).toContain('auth');
      expect(logoutOp?.requestBody).toBeUndefined();
      expect(logoutOp?.responses?.['204']).toBeDefined();
      expect(
        logoutOp?.responses?.['204']?.headers?.['Set-Cookie'],
      ).toBeDefined();
      expect(logoutOp?.security).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ [SWAGGER_COOKIE_SECURITY_NAME]: [] }),
        ]),
      );

      const meOp = document.paths['/api/auth/me']?.get;
      expect(meOp).toBeDefined();
      expect(meOp?.tags).toContain('auth');
      expect(meOp?.responses?.['200']).toBeDefined();
      expect(meOp?.responses?.['401']).toBeDefined();
      expect(meOp?.security).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ [SWAGGER_BEARER_SECURITY_NAME]: [] }),
        ]),
      );
    });

    it('provides contextual error examples and backtick-escaped placeholders in descriptions', () => {
      const ready503Example =
        document.paths['/api/health/ready']?.get?.responses?.['503']?.content?.[
          'application/json'
        ]?.example;
      expect(ready503Example).toMatchObject({
        status: 'error',
        database: 'down',
      });

      const register409Example =
        document.paths['/api/auth/register']?.post?.responses?.['409']
          ?.content?.['application/json']?.example;
      expect(register409Example).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
      });

      const login401Example =
        document.paths['/api/auth/login']?.post?.responses?.['401']?.content?.[
          'application/json'
        ]?.example;
      expect(login401Example).toMatchObject({
        statusCode: 401,
        error: 'Unauthorized',
      });

      const setCookieDesc =
        document.paths['/api/auth/register']?.post?.responses?.['201']
          ?.headers?.['Set-Cookie']?.description;
      expect(setCookieDesc).toContain('`refresh_token=<jwt>;');

      const meDesc = document.paths['/api/auth/me']?.get?.description;
      expect(meDesc).toContain('`Authorization: Bearer <accessToken>`');

      const accessTokenDesc = document.components?.schemas?.AuthResponseDto
        ?.properties?.accessToken?.description as string | undefined;
      expect(accessTokenDesc).toContain(
        '`Authorization: Bearer <accessToken>`',
      );
    });

    it('excludes passwordHash, password, and refreshToken from AuthResponseDto and AuthUserDto schemas (REQ-DOCS-04, REQ-DOCS-08)', () => {
      const schemas = document.components?.schemas ?? {};
      const authResponseProps = Object.keys(
        schemas.AuthResponseDto?.properties ?? {},
      );
      const authUserProps = Object.keys(schemas.AuthUserDto?.properties ?? {});

      for (const forbidden of ['passwordHash', 'password', 'refreshToken']) {
        expect(authResponseProps).not.toContain(forbidden);
        expect(authUserProps).not.toContain(forbidden);
      }

      expect(authResponseProps.sort()).toEqual(['accessToken', 'user']);
      expect(authUserProps.sort()).toEqual(['createdAt', 'email', 'id']);
    });

    it('does not leak JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, or DATABASE_URL in /api/docs-json (REQ-DOCS-08)', () => {
      const secrets = [
        getEnvValue('JWT_ACCESS_SECRET'),
        getEnvValue('JWT_REFRESH_SECRET'),
        getEnvValue('DATABASE_URL'),
        process.env.JWT_ACCESS_SECRET,
        process.env.JWT_REFRESH_SECRET,
        process.env.DATABASE_URL,
      ].filter(
        (value): value is string =>
          typeof value === 'string' && value.length > 0,
      );

      expect(secrets.length).toBeGreaterThanOrEqual(2);
      for (const secret of secrets) {
        expect(rawJson).not.toContain(secret);
      }
    });
  });

  describe('environment flag handling (REQ-DOCS-02)', () => {
    let app: INestApplication<App> | undefined;

    afterEach(async () => {
      if (app) {
        await app.close();
        app = undefined;
      }
      restoreEnv();
    });

    it('returns 404 for /api/docs and /api/docs-json in production when SWAGGER_ENABLED is unset, keeping /api/health at 200', async () => {
      const ctx = await createSwaggerApp({
        NODE_ENV: 'production',
        SWAGGER_ENABLED: undefined,
      });
      app = ctx.app;

      await request(app.getHttpServer()).get('/api/docs').expect(404);
      await request(app.getHttpServer()).get('/api/docs-json').expect(404);
      await request(app.getHttpServer()).get('/api/health').expect(200);
    });

    it('returns 404 for /api/docs and /api/docs-json in development when SWAGGER_ENABLED=false', async () => {
      const ctx = await createSwaggerApp({
        NODE_ENV: 'development',
        SWAGGER_ENABLED: 'false',
      });
      app = ctx.app;

      await request(app.getHttpServer()).get('/api/docs').expect(404);
      await request(app.getHttpServer()).get('/api/docs-json').expect(404);
      await request(app.getHttpServer()).get('/api/health').expect(200);
    });

    it('returns 200 for /api/docs and /api/docs-json in production when SWAGGER_ENABLED=true', async () => {
      const ctx = await createSwaggerApp({
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
      });
      app = ctx.app;

      await request(app.getHttpServer())
        .get('/api/docs')
        .redirects(1)
        .expect(200)
        .expect('content-type', /text\/html/i);

      await request(app.getHttpServer())
        .get('/api/docs-json')
        .expect(200)
        .expect('content-type', /application\/json/i);
    });
  });
});

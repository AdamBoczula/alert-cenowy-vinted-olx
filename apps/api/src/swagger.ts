import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import {
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
} from './modules/auth/utils/refresh-token-cookie';
import {
  isSwaggerEnabled,
  SWAGGER_BEARER_SECURITY_NAME,
  SWAGGER_COOKIE_SECURITY_NAME,
  SWAGGER_DOCS_PATH,
  SWAGGER_JSON_PATH,
  SWAGGER_SITE_TITLE,
  SWAGGER_TITLE,
  SWAGGER_VERSION,
} from './swagger.config';

interface SwaggerRequest {
  credentials?: string;
}

const SWAGGER_DESCRIPTION = [
  'REST API documentation for **Alert Cenowy (OLX & Vinted)**.',
  '',
  '### How to test the authentication flow in Swagger UI',
  '1. Call `POST /api/auth/register` or `POST /api/auth/login`.',
  '2. Copy `accessToken` from the response and click **Authorize** (`bearer`).',
  '3. Call the protected endpoint `GET /api/auth/me` (the token persists across reloads via `persistAuthorization: true`).',
  '4. Test `POST /api/auth/refresh` (no JSON body) — the cookie will be rotated.',
  '5. Call `POST /api/auth/logout` (no JSON body) — the cookie will be cleared.',
  '',
  `> **Note on the \`${REFRESH_TOKEN_COOKIE_NAME}\` cookie:** it is set with \`HttpOnly\`, \`SameSite=Strict\`, \`Path=${REFRESH_TOKEN_COOKIE_PATH}\`, and \`Secure\` according to \`AUTH_COOKIE_SECURE\`. The browser manages it automatically — it cannot be read or manually injected via JavaScript or the Authorize dialog. For local HTTP testing, set \`AUTH_COOKIE_SECURE=false\`.`,
].join('\n');

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle(SWAGGER_TITLE)
    .setDescription(SWAGGER_DESCRIPTION)
    .setVersion(SWAGGER_VERSION)
    .addTag('health', 'API liveness and readiness status')
    .addTag(
      'auth',
      'User registration, login, JWT sessions, and HttpOnly refresh cookie',
    )
    .addTag(
      'watchers',
      'Price alert (watcher) configuration CRUD for authenticated users',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
        description:
          'Paste only the JWT accessToken (without the "Bearer " prefix).',
      },
      SWAGGER_BEARER_SECURITY_NAME,
    )
    .addCookieAuth(
      REFRESH_TOKEN_COOKIE_NAME,
      {
        type: 'apiKey',
        in: 'cookie',
        name: REFRESH_TOKEN_COOKIE_NAME,
        description: `HttpOnly cookie (SameSite=Strict, Path=${REFRESH_TOKEN_COOKIE_PATH}, Secure controlled by AUTH_COOKIE_SECURE). Managed automatically by the browser — cannot be read or manually injected via JavaScript or the Authorize dialog.`,
      },
      SWAGGER_COOKIE_SECURITY_NAME,
    )
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): boolean {
  const configService = app.get(ConfigService);
  const enabled = isSwaggerEnabled({
    NODE_ENV: configService.get<unknown>('NODE_ENV'),
    SWAGGER_ENABLED: configService.get<unknown>('SWAGGER_ENABLED'),
  });

  if (!enabled) {
    return false;
  }

  const document = createOpenApiDocument(app);

  // Pure function with no closures: swagger-ui-express serializes it via .toString().
  const requestInterceptor = (req: SwaggerRequest): SwaggerRequest => {
    req.credentials = 'include';
    return req;
  };

  SwaggerModule.setup(SWAGGER_DOCS_PATH, app, document, {
    useGlobalPrefix: true,
    jsonDocumentUrl: SWAGGER_JSON_PATH,
    customSiteTitle: SWAGGER_SITE_TITLE,
    swaggerOptions: {
      persistAuthorization: true,
      withCredentials: true,
      requestInterceptor,
    },
  });

  return true;
}

import { createHash, randomUUID } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_REFRESH_TOKEN_MAX_LENGTH,
  type AuthResponse,
  type AuthUser,
} from '@alert-cenowy/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { validateAuthEnv } from '../src/modules/auth/auth.config';
import {
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
} from '../src/modules/auth/utils/refresh-token-cookie';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const ALLOWED_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const DISALLOWED_ORIGIN = 'https://evil.example';
const DEFAULT_PASSWORD = 'BezpieczneHaslo123';
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_8601_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

interface ParsedCookie {
  raw: string;
  value: string;
  attrsLower: string[];
  attrMap: Map<string, string | true>;
}

interface JwtClaims {
  sub: string;
  email?: string;
  type: string;
  jti: string;
  iat: number;
  exp: number;
}

function getSetCookieHeaders(response: request.Response): string[] {
  const header: unknown = response.headers['set-cookie'];
  if (Array.isArray(header)) {
    return header.filter((entry): entry is string => typeof entry === 'string');
  }
  if (typeof header === 'string') {
    return [header];
  }
  return [];
}

function parseRefreshCookie(response: request.Response): ParsedCookie | null {
  const cookies = getSetCookieHeaders(response);
  const raw = cookies.find((entry) =>
    entry.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`),
  );
  if (!raw) {
    return null;
  }

  const parts = raw.split(';').map((part) => part.trim());
  const firstPart = parts[0] ?? '';
  const eqIndex = firstPart.indexOf('=');
  const value = eqIndex >= 0 ? firstPart.slice(eqIndex + 1) : '';
  const attrs = parts.slice(1);
  const attrMap = new Map<string, string | true>();

  for (const attr of attrs) {
    const idx = attr.indexOf('=');
    if (idx === -1) {
      attrMap.set(attr.toLowerCase(), true);
    } else {
      attrMap.set(attr.slice(0, idx).toLowerCase(), attr.slice(idx + 1));
    }
  }

  return {
    raw,
    value,
    attrsLower: attrs.map((attr) => attr.toLowerCase()),
    attrMap,
  };
}

function expectSetRefreshCookie(
  response: request.Response,
  options: { secure: boolean },
): ParsedCookie {
  const cookie = parseRefreshCookie(response);
  expect(cookie).not.toBeNull();
  const parsed = cookie as ParsedCookie;

  expect(parsed.value.length).toBeGreaterThan(20);
  expect(parsed.attrMap.get('httponly')).toBe(true);
  expect(parsed.attrMap.get('samesite')?.toString().toLowerCase()).toBe(
    'strict',
  );
  expect(parsed.attrMap.get('path')).toBe(REFRESH_TOKEN_COOKIE_PATH);

  const maxAge = parsed.attrMap.get('max-age');
  expect(typeof maxAge).toBe('string');
  expect(Number(maxAge)).toBeGreaterThan(0);

  if (options.secure) {
    expect(parsed.attrMap.get('secure')).toBe(true);
  } else {
    expect(parsed.attrMap.has('secure')).toBe(false);
  }

  return parsed;
}

function expectClearedRefreshCookie(
  response: request.Response,
  options: { secure: boolean },
): void {
  const cookie = parseRefreshCookie(response);
  expect(cookie).not.toBeNull();
  const parsed = cookie as ParsedCookie;

  expect(parsed.value).toBe('');
  expect(parsed.attrMap.get('httponly')).toBe(true);
  expect(parsed.attrMap.get('samesite')?.toString().toLowerCase()).toBe(
    'strict',
  );
  expect(parsed.attrMap.get('path')).toBe(REFRESH_TOKEN_COOKIE_PATH);

  const expires = parsed.attrMap.get('expires');
  const maxAge = parsed.attrMap.get('max-age');
  const isExpired =
    (typeof expires === 'string' && Date.parse(expires) <= Date.now()) ||
    (typeof maxAge === 'string' && Number(maxAge) <= 0);
  expect(isExpired).toBe(true);

  if (options.secure) {
    expect(parsed.attrMap.get('secure')).toBe(true);
  } else {
    expect(parsed.attrMap.has('secure')).toBe(false);
  }
}

function expectNoRefreshCookie(response: request.Response): void {
  expect(parseRefreshCookie(response)).toBeNull();
}

function expectSafeAuthResponse(
  body: unknown,
  expectedEmail: string,
): AuthResponse {
  expect(typeof body).toBe('object');
  expect(body).not.toBeNull();

  const record = body as Record<string, unknown>;
  expect(Object.keys(record).sort()).toEqual(['accessToken', 'user']);
  expect(record).not.toHaveProperty('refreshToken');
  expect(typeof record.accessToken).toBe('string');
  expect((record.accessToken as string).length).toBeGreaterThan(20);

  const user = record.user as Record<string, unknown>;
  expect(Object.keys(user).sort()).toEqual(['createdAt', 'email', 'id']);
  expect(user).not.toHaveProperty('passwordHash');
  expect(user).not.toHaveProperty('password');
  expect(user.id).toMatch(UUID_REGEX);
  expect(user.email).toBe(expectedEmail);
  expect(user.createdAt).toMatch(ISO_8601_UTC_REGEX);

  return body as AuthResponse;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function decodeJwtPayload(token: string): JwtClaims {
  const parts = token.split('.');
  expect(parts).toHaveLength(3);
  const decoded = Buffer.from(parts[1] as string, 'base64url').toString('utf8');
  return JSON.parse(decoded) as JwtClaims;
}

function tamperJwtPayload(token: string): string {
  const [header, payload, signature] = token.split('.');
  const claims = JSON.parse(
    Buffer.from(payload as string, 'base64url').toString('utf8'),
  ) as Record<string, unknown>;
  claims.sub = randomUUID();
  const modifiedPayload = Buffer.from(JSON.stringify(claims)).toString(
    'base64url',
  );
  return `${header}.${modifiedPayload}.${signature}`;
}

function expectNoSensitiveLeak(payload: unknown, secrets: string[] = []): void {
  const serialized =
    typeof payload === 'string' ? payload : JSON.stringify(payload);
  const lower = serialized.toLowerCase();

  expect(lower).not.toContain('passwordhash');
  expect(lower).not.toContain('refreshtoken');
  expect(lower).not.toContain('tokenhash');
  expect(lower).not.toContain('stack');
  expect(lower).not.toContain('jwt_access_secret');
  expect(lower).not.toContain('jwt_refresh_secret');

  for (const secret of secrets) {
    if (secret.length > 0) {
      expect(serialized).not.toContain(secret);
    }
  }
}

describe('Auth API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let accessSecret: string;
  let refreshSecret: string;

  const createdUserIds = new Set<string>();
  const createdEmails = new Set<string>();

  function uniqueEmail(prefix = 'user'): string {
    const email = `test-auth-${prefix}-${randomUUID()}@example.local`;
    createdEmails.add(email);
    return email;
  }

  async function registerUser(
    email = uniqueEmail(),
    password = DEFAULT_PASSWORD,
  ): Promise<{
    response: request.Response;
    body: AuthResponse;
    refreshCookie: ParsedCookie;
  }> {
    createdEmails.add(email.trim().toLowerCase());
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password })
      .expect(201);

    const body = expectSafeAuthResponse(
      response.body,
      email.trim().toLowerCase(),
    );
    createdUserIds.add(body.user.id);
    const refreshCookie = expectSetRefreshCookie(response, { secure: false });

    return { response, body, refreshCookie };
  }

  async function loginUser(
    email: string,
    password = DEFAULT_PASSWORD,
  ): Promise<{
    response: request.Response;
    body: AuthResponse;
    refreshCookie: ParsedCookie;
  }> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);

    const body = expectSafeAuthResponse(
      response.body,
      email.trim().toLowerCase(),
    );
    const refreshCookie = expectSetRefreshCookie(response, { secure: false });

    return { response, body, refreshCookie };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = new JwtService();
    const configService = app.get(ConfigService);
    accessSecret = configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    refreshSecret = configService.getOrThrow<string>('JWT_REFRESH_SECRET');
  });

  afterEach(async () => {
    const ids = Array.from(createdUserIds);
    const emails = Array.from(createdEmails);
    createdUserIds.clear();
    createdEmails.clear();

    if (ids.length > 0 || emails.length > 0) {
      await prisma.user.deleteMany({
        where: {
          OR: [
            ...(ids.length > 0 ? [{ id: { in: ids } }] : []),
            ...(emails.length > 0 ? [{ email: { in: emails } }] : []),
          ],
        },
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/register (REQ-AUTH-01, REQ-AUTH-02)', () => {
    it('registers user, hashes password with argon2id, stores SHA-256 refresh hash, and sets HttpOnly cookie', async () => {
      const email = uniqueEmail('reg');
      const { response, body, refreshCookie } = await registerUser(
        email,
        DEFAULT_PASSWORD,
      );

      expectNoSensitiveLeak(response.body, [
        DEFAULT_PASSWORD,
        accessSecret,
        refreshSecret,
        refreshCookie.value,
        sha256Hex(refreshCookie.value),
      ]);

      const dbUser = await prisma.user.findUnique({
        where: { id: body.user.id },
        include: { refreshTokens: true },
      });

      expect(dbUser).not.toBeNull();
      expect(dbUser?.email).toBe(email);
      expect(dbUser?.passwordHash.startsWith('$argon2id$')).toBe(true);
      expect(dbUser?.passwordHash).not.toBe(DEFAULT_PASSWORD);
      expect(dbUser?.passwordHash).not.toContain(DEFAULT_PASSWORD);

      expect(dbUser?.refreshTokens).toHaveLength(1);
      const tokenRecord = dbUser?.refreshTokens[0];
      expect(tokenRecord?.tokenHash).toMatch(SHA256_HEX_REGEX);
      expect(tokenRecord?.tokenHash).toBe(sha256Hex(refreshCookie.value));
      expect(tokenRecord?.tokenHash).not.toBe(refreshCookie.value);
      expect(tokenRecord?.revokedAt).toBeNull();
      expect(tokenRecord?.replacedById).toBeNull();
    });

    it('normalizes email (trim + lowercase) on registration', async () => {
      const rawLocal = `Jan.Kowalski.${randomUUID()}`;
      const rawEmail = `  ${rawLocal}@EXAMPLE.Local  `;
      const normalized = rawEmail.trim().toLowerCase();

      const { body } = await registerUser(rawEmail, DEFAULT_PASSWORD);
      expect(body.user.email).toBe(normalized);

      const persisted = await prisma.user.findUnique({
        where: { email: normalized },
      });
      expect(persisted?.id).toBe(body.user.id);
    });

    it('uses unique salt per account for identical passwords', async () => {
      const userA = await registerUser(uniqueEmail('salt-a'), DEFAULT_PASSWORD);
      const userB = await registerUser(uniqueEmail('salt-b'), DEFAULT_PASSWORD);

      const [dbA, dbB] = await Promise.all([
        prisma.user.findUnique({ where: { id: userA.body.user.id } }),
        prisma.user.findUnique({ where: { id: userB.body.user.id } }),
      ]);

      expect(dbA?.passwordHash).not.toBe(dbB?.passwordHash);
      expect(dbA?.passwordHash).not.toBe(DEFAULT_PASSWORD);
      expect(dbB?.passwordHash).not.toBe(DEFAULT_PASSWORD);
    });

    it('rejects duplicate email with case/whitespace variants as 409 without Set-Cookie', async () => {
      const email = uniqueEmail('dup');
      const existing = await registerUser(email, DEFAULT_PASSWORD);

      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          email: `  ${email.toUpperCase()}  `,
          password: 'AnotherPassword123',
        })
        .expect(409);

      expectNoRefreshCookie(response);
      expectNoSensitiveLeak(response.body, [
        'AnotherPassword123',
        accessSecret,
        refreshSecret,
      ]);

      const users = await prisma.user.findMany({ where: { email } });
      expect(users).toHaveLength(1);
      expect(users[0]?.id).toBe(existing.body.user.id);

      const tokens = await prisma.refreshToken.findMany({
        where: { userId: existing.body.user.id },
      });
      expect(tokens).toHaveLength(1);
    });

    it.each([
      [
        'invalid email format',
        { email: 'not-an-email', password: DEFAULT_PASSWORD },
      ],
      [
        'password shorter than 8 chars',
        { email: 'valid-short@example.local', password: '1234567' },
      ],
      [
        'password longer than 128 chars',
        {
          email: 'valid-long@example.local',
          password: 'a'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1),
        },
      ],
      ['empty password', { email: 'valid-empty@example.local', password: '' }],
      ['missing password', { email: 'valid-missing@example.local' }],
      [
        'unknown extra field',
        {
          email: 'valid-extra@example.local',
          password: DEFAULT_PASSWORD,
          role: 'admin',
        },
      ],
      [
        'non-string password',
        { email: 'valid-num@example.local', password: 12345678 },
      ],
    ])('rejects %s with 400 without Set-Cookie', async (_label, payload) => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(payload)
        .expect(400);

      expectNoRefreshCookie(response);
      expectNoSensitiveLeak(response.body, [
        DEFAULT_PASSWORD,
        accessSecret,
        refreshSecret,
      ]);

      if (typeof payload.email === 'string') {
        const count = await prisma.user.count({
          where: { email: payload.email.trim().toLowerCase() },
        });
        expect(count).toBe(0);
      }
    });

    it('handles concurrent registration of the same email with one 201 and one 409', async () => {
      const email = uniqueEmail('race');
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post('/api/auth/register')
          .send({ email, password: DEFAULT_PASSWORD }),
        request(app.getHttpServer())
          .post('/api/auth/register')
          .send({
            email: `  ${email.toUpperCase()}  `,
            password: DEFAULT_PASSWORD,
          }),
      ]);

      const responses = [res1, res2];
      const statuses = responses.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409]);

      const winner = responses.find((r) => r.status === 201)!;
      const loser = responses.find((r) => r.status === 409)!;

      const winnerBody = expectSafeAuthResponse(winner.body, email);
      createdUserIds.add(winnerBody.user.id);
      expectSetRefreshCookie(winner, { secure: false });
      expectNoRefreshCookie(loser);

      const userCount = await prisma.user.count({ where: { email } });
      expect(userCount).toBe(1);
    });
  });

  describe('POST /api/auth/login (REQ-AUTH-03)', () => {
    it('logs in with normalized email, supports multiple sessions, and sets HttpOnly cookie', async () => {
      const email = uniqueEmail('login');
      const reg = await registerUser(email, DEFAULT_PASSWORD);

      const loginRes = await loginUser(
        `  ${email.toUpperCase()}  `,
        DEFAULT_PASSWORD,
      );

      expect(loginRes.body.user.id).toBe(reg.body.user.id);
      expect(loginRes.refreshCookie.value).not.toBe(reg.refreshCookie.value);
      expectNoSensitiveLeak(loginRes.response.body, [
        DEFAULT_PASSWORD,
        accessSecret,
        refreshSecret,
        loginRes.refreshCookie.value,
      ]);

      const activeTokens = await prisma.refreshToken.findMany({
        where: { userId: reg.body.user.id, revokedAt: null },
      });
      expect(activeTokens).toHaveLength(2);
    });

    it('returns identical 401 error for wrong password and non-existent email without Set-Cookie', async () => {
      const email = uniqueEmail('enum');
      const reg = await registerUser(email, DEFAULT_PASSWORD);
      const missingEmail = uniqueEmail('missing');

      const wrongPasswordRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: 'WrongPassword123' })
        .expect(401);

      const missingUserRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: missingEmail, password: 'WrongPassword123' })
        .expect(401);

      expect(wrongPasswordRes.body).toEqual(missingUserRes.body);
      expectNoRefreshCookie(wrongPasswordRes);
      expectNoRefreshCookie(missingUserRes);
      expectNoSensitiveLeak(wrongPasswordRes.body, [
        'WrongPassword123',
        accessSecret,
        refreshSecret,
      ]);

      const tokens = await prisma.refreshToken.findMany({
        where: { userId: reg.body.user.id },
      });
      expect(tokens).toHaveLength(1);
    });

    it.each([
      ['missing email', { password: DEFAULT_PASSWORD }],
      ['missing password', { email: 'login-bad@example.local' }],
      ['invalid email', { email: 'bad-email', password: DEFAULT_PASSWORD }],
      [
        'non-string password',
        { email: 'login-bad@example.local', password: 12345678 },
      ],
      [
        'unknown field',
        {
          email: 'login-bad@example.local',
          password: DEFAULT_PASSWORD,
          extra: true,
        },
      ],
    ])(
      'rejects invalid login payload (%s) with 400 without Set-Cookie',
      async (_label, payload) => {
        const response = await request(app.getHttpServer())
          .post('/api/auth/login')
          .send(payload)
          .expect(400);

        expectNoRefreshCookie(response);
      },
    );
  });

  describe('JWT tokens and fail-fast configuration (REQ-AUTH-04)', () => {
    it('issues distinguishable access and refresh JWTs with valid claims', async () => {
      const email = uniqueEmail('claims');
      const { body, refreshCookie } = await registerUser(
        email,
        DEFAULT_PASSWORD,
      );

      expect(body.accessToken).not.toBe(refreshCookie.value);

      const accessClaims = decodeJwtPayload(body.accessToken);
      const refreshClaims = decodeJwtPayload(refreshCookie.value);

      expect(accessClaims.sub).toBe(body.user.id);
      expect(accessClaims.type).toBe('access');
      expect(accessClaims.jti).toMatch(UUID_REGEX);
      expect(typeof accessClaims.iat).toBe('number');
      expect(typeof accessClaims.exp).toBe('number');

      expect(refreshClaims.sub).toBe(body.user.id);
      expect(refreshClaims.type).toBe('refresh');
      expect(refreshClaims.jti).toMatch(UUID_REGEX);
      expect(typeof refreshClaims.iat).toBe('number');
      expect(typeof refreshClaims.exp).toBe('number');

      expect(accessClaims.jti).not.toBe(refreshClaims.jti);
      expect(accessClaims.exp - accessClaims.iat).toBeLessThan(
        refreshClaims.exp - refreshClaims.iat,
      );
    });

    it('rejects tampered tokens, foreign-signed tokens, and swapped access/refresh tokens', async () => {
      const { body, refreshCookie } = await registerUser(uniqueEmail('jwt'));

      const tamperedAccess = tamperJwtPayload(body.accessToken);
      const tamperedRefresh = tamperJwtPayload(refreshCookie.value);
      const foreignAccess = await jwtService.signAsync(
        {
          sub: body.user.id,
          email: body.user.email,
          type: 'access',
          jti: randomUUID(),
        },
        {
          secret: 'foreign-secret-at-least-32-chars-long-000',
          algorithm: 'HS256',
          expiresIn: '15m',
        },
      );
      const foreignRefresh = await jwtService.signAsync(
        { sub: body.user.id, type: 'refresh', jti: randomUUID() },
        {
          secret: 'foreign-secret-at-least-32-chars-long-000',
          algorithm: 'HS256',
          expiresIn: '7d',
        },
      );

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${tamperedAccess}`)
        .expect(401);

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${foreignAccess}`)
        .expect(401);

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${refreshCookie.value}`)
        .expect(401);

      for (const badRefresh of [
        tamperedRefresh,
        foreignRefresh,
        body.accessToken,
      ]) {
        const res = await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${badRefresh}`)
          .expect(401);

        expectClearedRefreshCookie(res, { secure: false });
      }
    });

    it('fails fast on invalid auth environment configuration', () => {
      const validEnv: Record<string, unknown> = {
        JWT_ACCESS_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        AUTH_COOKIE_SECURE: 'false',
        CORS_ORIGIN: 'http://localhost:5173',
      };

      expect(() => validateAuthEnv(validEnv)).not.toThrow();

      expect(() =>
        validateAuthEnv({ ...validEnv, JWT_ACCESS_SECRET: undefined }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({ ...validEnv, JWT_REFRESH_SECRET: undefined }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short' }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({
          ...validEnv,
          JWT_REFRESH_SECRET: validEnv.JWT_ACCESS_SECRET,
        }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({ ...validEnv, AUTH_COOKIE_SECURE: 'yes' }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({ ...validEnv, CORS_ORIGIN: '*' }),
      ).toThrow();
      expect(() =>
        validateAuthEnv({ ...validEnv, CORS_ORIGIN: 'https://*.example.com' }),
      ).toThrow();
    });
  });

  describe('POST /api/auth/refresh (REQ-AUTH-05)', () => {
    it('rotates refresh token cookie without JSON body and marks old token as replaced', async () => {
      const email = uniqueEmail('rotate');
      const reg = await registerUser(email, DEFAULT_PASSWORD);

      const refreshRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
        )
        .expect(200);

      const body = expectSafeAuthResponse(refreshRes.body, email);
      const nextCookie = expectSetRefreshCookie(refreshRes, { secure: false });
      expect(nextCookie.value).not.toBe(reg.refreshCookie.value);
      expectNoSensitiveLeak(refreshRes.body, [
        accessSecret,
        refreshSecret,
        reg.refreshCookie.value,
        nextCookie.value,
      ]);

      const oldRecord = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(reg.refreshCookie.value) },
      });
      const newRecord = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(nextCookie.value) },
      });

      expect(oldRecord).not.toBeNull();
      expect(newRecord).not.toBeNull();
      expect(oldRecord?.revokedAt).not.toBeNull();
      expect(oldRecord?.replacedById).toBe(newRecord?.id);
      expect(newRecord?.revokedAt).toBeNull();
      expect(newRecord?.replacedById).toBeNull();
      expect(body.user.id).toBe(reg.body.user.id);
    });

    it('ignores refreshToken provided in JSON body when cookie is missing', async () => {
      const reg = await registerUser(uniqueEmail('ignore-body'));

      const response = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: reg.refreshCookie.value })
        .expect(401);

      expectClearedRefreshCookie(response, { secure: false });

      const activeCount = await prisma.refreshToken.count({
        where: { userId: reg.body.user.id, revokedAt: null },
      });
      expect(activeCount).toBe(1);
    });

    it('detects reuse of rotated token, clears cookie, and revokes all active sessions', async () => {
      const email = uniqueEmail('reuse');
      const session1 = await registerUser(email, DEFAULT_PASSWORD);
      const session3 = await loginUser(email, DEFAULT_PASSWORD);

      const rotateRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${session1.refreshCookie.value}`,
        )
        .expect(200);
      const session2Cookie = expectSetRefreshCookie(rotateRes, {
        secure: false,
      });

      // Replay old rotated token from session 1.
      const reuseRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${session1.refreshCookie.value}`,
        )
        .expect(401);
      expectClearedRefreshCookie(reuseRes, { secure: false });

      const activeAfterReuse = await prisma.refreshToken.count({
        where: { userId: session1.body.user.id, revokedAt: null },
      });
      expect(activeAfterReuse).toBe(0);

      for (const token of [
        session2Cookie.value,
        session3.refreshCookie.value,
      ]) {
        const res = await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${token}`)
          .expect(401);
        expectClearedRefreshCookie(res, { secure: false });
      }
    });

    it('handles concurrent rotation of the same token with one 200, one 401, and revokes sessions', async () => {
      const reg = await registerUser(uniqueEmail('race-refresh'));

      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set(
            'Cookie',
            `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
          ),
        request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set(
            'Cookie',
            `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
          ),
      ]);

      const responses = [res1, res2];
      expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);

      const winner = responses.find((r) => r.status === 200)!;
      const loser = responses.find((r) => r.status === 401)!;

      const winnerCookie = expectSetRefreshCookie(winner, { secure: false });
      expectClearedRefreshCookie(loser, { secure: false });

      const activeCount = await prisma.refreshToken.count({
        where: { userId: reg.body.user.id, revokedAt: null },
      });
      expect(activeCount).toBe(0);

      const followUp = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${winnerCookie.value}`)
        .expect(401);
      expectClearedRefreshCookie(followUp, { secure: false });
    });

    it('clears cookie and returns 401 for missing, empty, oversized, expired, and deleted-user tokens', async () => {
      const missingRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .expect(401);
      expectClearedRefreshCookie(missingRes, { secure: false });

      const emptyRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=   `)
        .expect(401);
      expectClearedRefreshCookie(emptyRes, { secure: false });

      const oversized = 'x'.repeat(AUTH_REFRESH_TOKEN_MAX_LENGTH + 1);
      const oversizedRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${oversized}`)
        .expect(401);
      expectClearedRefreshCookie(oversizedRes, { secure: false });

      const reg = await registerUser(uniqueEmail('expired'));
      const expiredJwt = await jwtService.signAsync(
        { sub: reg.body.user.id, type: 'refresh', jti: randomUUID() },
        { secret: refreshSecret, algorithm: 'HS256', expiresIn: -10 },
      );
      const expiredJwtRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${expiredJwt}`)
        .expect(401);
      expectClearedRefreshCookie(expiredJwtRes, { secure: false });

      // Valid JWT signature, expired DB record.
      await prisma.refreshToken.update({
        where: { tokenHash: sha256Hex(reg.refreshCookie.value) },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expiredDbRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
        )
        .expect(401);
      expectClearedRefreshCookie(expiredDbRes, { secure: false });

      // Deleted user with valid token.
      const deletedUser = await registerUser(uniqueEmail('deleted-refresh'));
      await prisma.user.delete({ where: { id: deletedUser.body.user.id } });
      createdUserIds.delete(deletedUser.body.user.id);

      const deletedUserRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${deletedUser.refreshCookie.value}`,
        )
        .expect(401);
      expectClearedRefreshCookie(deletedUserRes, { secure: false });
    });

    it('rejects logged-out token without revoking other active sessions', async () => {
      const email = uniqueEmail('logout-isolated');
      const sessionA = await registerUser(email, DEFAULT_PASSWORD);
      const sessionB = await loginUser(email, DEFAULT_PASSWORD);

      const logoutRes = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${sessionA.refreshCookie.value}`,
        )
        .expect(204);
      expectClearedRefreshCookie(logoutRes, { secure: false });

      const refreshARes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${sessionA.refreshCookie.value}`,
        )
        .expect(401);
      expectClearedRefreshCookie(refreshARes, { secure: false });

      const refreshBRes = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${sessionB.refreshCookie.value}`,
        )
        .expect(200);
      expectSafeAuthResponse(refreshBRes.body, email);
      expectSetRefreshCookie(refreshBRes, { secure: false });
    });
  });

  describe('POST /api/auth/logout (REQ-AUTH-06)', () => {
    it('revokes only current session, keeps replacedById=null, and is idempotent', async () => {
      const email = uniqueEmail('logout');
      const sessionA = await registerUser(email, DEFAULT_PASSWORD);
      const sessionB = await loginUser(email, DEFAULT_PASSWORD);

      const firstLogout = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${sessionA.refreshCookie.value}`,
        )
        .expect(204);
      expect(firstLogout.text).toBe('');
      expectClearedRefreshCookie(firstLogout, { secure: false });

      const recordAfterFirst = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(sessionA.refreshCookie.value) },
      });
      const sessionBRecord = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(sessionB.refreshCookie.value) },
      });

      expect(recordAfterFirst?.revokedAt).not.toBeNull();
      expect(recordAfterFirst?.replacedById).toBeNull();
      expect(sessionBRecord?.revokedAt).toBeNull();

      // Idempotent second logout must not change revokedAt.
      const secondLogout = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set(
          'Cookie',
          `${REFRESH_TOKEN_COOKIE_NAME}=${sessionA.refreshCookie.value}`,
        )
        .expect(204);
      expectClearedRefreshCookie(secondLogout, { secure: false });

      const recordAfterSecond = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(sessionA.refreshCookie.value) },
      });
      expect(recordAfterSecond?.revokedAt).toEqual(recordAfterFirst?.revokedAt);
    });

    it('returns 204 and clears cookie for missing, empty, oversized, unknown, or invalid tokens and ignores JSON body', async () => {
      const active = await registerUser(uniqueEmail('logout-body'));
      const unknownToken = await jwtService.signAsync(
        { sub: randomUUID(), type: 'refresh', jti: randomUUID() },
        { secret: refreshSecret, algorithm: 'HS256', expiresIn: '7d' },
      );

      const cases: Array<string | undefined> = [
        undefined,
        '',
        '   ',
        'z'.repeat(AUTH_REFRESH_TOKEN_MAX_LENGTH + 1),
        unknownToken,
        'not-a-valid-jwt',
      ];

      for (const token of cases) {
        const req = request(app.getHttpServer())
          .post('/api/auth/logout')
          .send({ refreshToken: active.refreshCookie.value });
        if (token !== undefined) {
          req.set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${token}`);
        }
        const res = await req.expect(204);
        expectClearedRefreshCookie(res, { secure: false });
      }

      // Active cookie was not sent in the Cookie header, so it must stay active.
      const activeRecord = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256Hex(active.refreshCookie.value) },
      });
      expect(activeRecord?.revokedAt).toBeNull();
    });
  });

  describe('GET /api/auth/me (REQ-AUTH-07)', () => {
    it('returns current user without passwordHash and isolates User A from User B', async () => {
      const userA = await registerUser(uniqueEmail('me-a'), DEFAULT_PASSWORD);
      const userB = await registerUser(uniqueEmail('me-b'), DEFAULT_PASSWORD);

      const resA = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${userA.body.accessToken}`)
        .expect(200);

      const resB = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${userB.body.accessToken}`)
        .expect(200);

      const bodyA = resA.body as AuthUser;
      const bodyB = resB.body as AuthUser;

      expect(Object.keys(bodyA).sort()).toEqual(['createdAt', 'email', 'id']);
      expect(bodyA).toEqual(userA.body.user);
      expect(bodyB).toEqual(userB.body.user);
      expect(bodyA.id).not.toBe(bodyB.id);
      expectNoSensitiveLeak(bodyA, [DEFAULT_PASSWORD, accessSecret]);
    });

    it('rejects missing/malformed Authorization header, expired access token, refresh token, and deleted user', async () => {
      const user = await registerUser(uniqueEmail('me-err'), DEFAULT_PASSWORD);
      const expiredAccess = await jwtService.signAsync(
        {
          sub: user.body.user.id,
          email: user.body.user.email,
          type: 'access',
          jti: randomUUID(),
        },
        { secret: accessSecret, algorithm: 'HS256', expiresIn: -10 },
      );

      await request(app.getHttpServer()).get('/api/auth/me').expect(401);

      for (const authHeader of [
        `Basic ${user.body.accessToken}`,
        'Bearer ',
        'Bearer',
        user.body.accessToken,
        `Bearer ${expiredAccess}`,
        `Bearer ${user.refreshCookie.value}`,
      ]) {
        await request(app.getHttpServer())
          .get('/api/auth/me')
          .set('Authorization', authHeader)
          .expect(401);
      }

      await prisma.user.delete({ where: { id: user.body.user.id } });
      createdUserIds.delete(user.body.user.id);

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${user.body.accessToken}`)
        .expect(401);
    });
  });

  describe('AUTH_COOKIE_SECURE=true', () => {
    it('sets and clears refresh_token cookie with Secure attribute when AUTH_COOKIE_SECURE=true', async () => {
      let secureApp: INestApplication<App> | undefined;
      try {
        const moduleFixture: TestingModule = await Test.createTestingModule({
          imports: [AppModule],
        })
          .overrideProvider(ConfigService)
          .useValue(
            new ConfigService({
              ...process.env,
              AUTH_COOKIE_SECURE: 'true',
            }),
          )
          .compile();

        secureApp = moduleFixture.createNestApplication();
        configureApp(secureApp);
        await secureApp.init();

        const email = uniqueEmail('secure');
        const regRes = await request(secureApp.getHttpServer())
          .post('/api/auth/register')
          .send({ email, password: DEFAULT_PASSWORD })
          .expect(201);
        const regBody = expectSafeAuthResponse(regRes.body, email);
        createdUserIds.add(regBody.user.id);
        const regCookie = expectSetRefreshCookie(regRes, { secure: true });

        const loginRes = await request(secureApp.getHttpServer())
          .post('/api/auth/login')
          .send({ email, password: DEFAULT_PASSWORD })
          .expect(200);
        expectSetRefreshCookie(loginRes, { secure: true });

        const refreshRes = await request(secureApp.getHttpServer())
          .post('/api/auth/refresh')
          .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${regCookie.value}`)
          .expect(200);
        const rotatedCookie = expectSetRefreshCookie(refreshRes, {
          secure: true,
        });

        const failRefreshRes = await request(secureApp.getHttpServer())
          .post('/api/auth/refresh')
          .expect(401);
        expectClearedRefreshCookie(failRefreshRes, { secure: true });

        const logoutRes = await request(secureApp.getHttpServer())
          .post('/api/auth/logout')
          .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${rotatedCookie.value}`)
          .expect(204);
        expectClearedRefreshCookie(logoutRes, { secure: true });
      } finally {
        await secureApp?.close();
      }
    });
  });

  describe('CORS, log hygiene, and health regression (REQ-AUTH-08, REQ-AUTH-09)', () => {
    it('allows credentials with exact origin for allowed origin and denies disallowed origin', async () => {
      const preflightAllowed = await request(app.getHttpServer())
        .options('/api/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');

      expect([200, 204]).toContain(preflightAllowed.status);
      expect(preflightAllowed.headers['access-control-allow-origin']).toBe(
        ALLOWED_ORIGIN,
      );
      expect(preflightAllowed.headers['access-control-allow-origin']).not.toBe(
        '*',
      );
      expect(preflightAllowed.headers['access-control-allow-credentials']).toBe(
        'true',
      );

      const postAllowed = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN)
        .expect(401);

      expect(postAllowed.headers['access-control-allow-origin']).toBe(
        ALLOWED_ORIGIN,
      );
      expect(postAllowed.headers['access-control-allow-credentials']).toBe(
        'true',
      );

      const preflightDisallowed = await request(app.getHttpServer())
        .options('/api/auth/refresh')
        .set('Origin', DISALLOWED_ORIGIN)
        .set('Access-Control-Request-Method', 'POST');

      expect(
        preflightDisallowed.headers['access-control-allow-origin'],
      ).toBeUndefined();

      const postDisallowed = await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Origin', DISALLOWED_ORIGIN)
        .expect(401);

      expect(
        postDisallowed.headers['access-control-allow-origin'],
      ).toBeUndefined();
    });

    it('does not leak passwords, tokens, headers, or secrets into application logs', async () => {
      const capturedLogs: string[] = [];
      const capture = (...args: unknown[]) => {
        capturedLogs.push(args.map((arg) => String(arg)).join(' '));
      };

      const spies = [
        jest.spyOn(Logger.prototype, 'log').mockImplementation(capture),
        jest.spyOn(Logger.prototype, 'warn').mockImplementation(capture),
        jest.spyOn(Logger.prototype, 'error').mockImplementation(capture),
        jest.spyOn(Logger.prototype, 'debug').mockImplementation(capture),
        jest.spyOn(Logger.prototype, 'verbose').mockImplementation(capture),
      ];

      try {
        const email = uniqueEmail('logs');
        const reg = await registerUser(email, DEFAULT_PASSWORD);
        const login = await loginUser(email, DEFAULT_PASSWORD);

        const rotated = await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set(
            'Cookie',
            `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
          )
          .expect(200);
        const rotatedCookie = expectSetRefreshCookie(rotated, {
          secure: false,
        });

        // Trigger reuse detection warning log.
        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .set(
            'Cookie',
            `${REFRESH_TOKEN_COOKIE_NAME}=${reg.refreshCookie.value}`,
          )
          .expect(401);

        await request(app.getHttpServer())
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${login.body.accessToken}`)
          .expect(200);

        await request(app.getHttpServer())
          .post('/api/auth/logout')
          .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${rotatedCookie.value}`)
          .expect(204);

        const combinedLogs = capturedLogs.join('\n');
        const lowerLogs = combinedLogs.toLowerCase();

        expect(combinedLogs).not.toContain(DEFAULT_PASSWORD);
        expect(combinedLogs).not.toContain(reg.body.accessToken);
        expect(combinedLogs).not.toContain(login.body.accessToken);
        expect(combinedLogs).not.toContain(reg.refreshCookie.value);
        expect(combinedLogs).not.toContain(login.refreshCookie.value);
        expect(combinedLogs).not.toContain(rotatedCookie.value);
        expect(combinedLogs).not.toContain(sha256Hex(reg.refreshCookie.value));
        expect(combinedLogs).not.toContain(accessSecret);
        expect(combinedLogs).not.toContain(refreshSecret);
        expect(lowerLogs).not.toContain('authorization:');
        expect(lowerLogs).not.toContain('cookie:');
        expect(lowerLogs).not.toContain('set-cookie');
        expect(lowerLogs).not.toContain('refresh_token=');
      } finally {
        for (const spy of spies) {
          spy.mockRestore();
        }
      }
    });

    it('keeps GET /api/health and GET /api/health/ready publicly accessible without Authorization', async () => {
      await request(app.getHttpServer()).get('/api/health').expect(200);
      const readyRes = await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(200);

      expect(readyRes.body).toMatchObject({
        status: 'ok',
        service: 'alert-cenowy-api',
        database: 'up',
      });
    });
  });
});

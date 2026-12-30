import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { MarketplacePlatform, Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/modules/prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('Database schema and integrity (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const createdUserIds: string[] = [];

  function uniqueTestEmail(prefix = 'user'): string {
    return `test-${prefix}-${randomUUID()}@example.local`;
  }

  async function createTestUser(prefix = 'user') {
    const user = await prisma.user.create({
      data: {
        email: uniqueTestEmail(prefix),
        passwordHash: 'hashed-test-password-placeholder',
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
      createdUserIds.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a User with generated UUID id and timestamps', async () => {
    const email = uniqueTestEmail('create');

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: 'hashed-secret-value',
      },
    });
    createdUserIds.push(user.id);

    expect(user.id).toMatch(UUID_REGEX);
    expect(user.email).toBe(email);
    expect(user.passwordHash).toBe('hashed-secret-value');
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects duplicate User email with Prisma P2002 and keeps original record intact', async () => {
    const existing = await createTestUser('dup');

    let caughtError: unknown;
    try {
      await prisma.user.create({
        data: {
          email: existing.email,
          passwordHash: 'different-hash',
        },
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((caughtError as Prisma.PrismaClientKnownRequestError).code).toBe(
      'P2002',
    );

    const persisted = await prisma.user.findUnique({
      where: { email: existing.email },
    });
    expect(persisted?.id).toBe(existing.id);
    expect(persisted?.passwordHash).toBe(existing.passwordHash);
  });

  it('creates OLX and VINTED Watchers for one User with default isActive=true', async () => {
    const user = await createTestUser('watchers');

    const olxWatcher = await prisma.watcher.create({
      data: {
        userId: user.id,
        name: 'Rower szosowy OLX',
        platform: MarketplacePlatform.OLX,
        query: 'rower szosowy',
        minPrice: 100000,
        maxPrice: 350000,
      },
    });

    const vintedWatcher = await prisma.watcher.create({
      data: {
        userId: user.id,
        name: 'Kurtka zimowa Vinted',
        platform: MarketplacePlatform.VINTED,
        searchUrl: 'https://www.vinted.pl/catalog?search_text=kurtka',
      },
    });

    expect(olxWatcher.id).toMatch(UUID_REGEX);
    expect(olxWatcher.isActive).toBe(true);
    expect(olxWatcher.createdAt).toBeInstanceOf(Date);
    expect(olxWatcher.updatedAt).toBeInstanceOf(Date);

    expect(vintedWatcher.id).toMatch(UUID_REGEX);
    expect(vintedWatcher.isActive).toBe(true);
    expect(vintedWatcher.createdAt).toBeInstanceOf(Date);
    expect(vintedWatcher.updatedAt).toBeInstanceOf(Date);

    const userWithWatchers = await prisma.user.findUnique({
      where: { id: user.id },
      include: { watchers: true },
    });

    expect(userWithWatchers?.watchers).toHaveLength(2);
    expect(userWithWatchers?.watchers.map((w) => w.platform).sort()).toEqual([
      MarketplacePlatform.OLX,
      MarketplacePlatform.VINTED,
    ]);
  });

  it('rejects Watcher for non-existent userId with Prisma P2003 and leaves no orphan', async () => {
    const missingUserId = randomUUID();

    let caughtError: unknown;
    try {
      await prisma.watcher.create({
        data: {
          userId: missingUserId,
          name: 'Orphan watcher',
          platform: MarketplacePlatform.OLX,
          query: 'iphone',
        },
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((caughtError as Prisma.PrismaClientKnownRequestError).code).toBe(
      'P2003',
    );

    const orphanCount = await prisma.watcher.count({
      where: { userId: missingUserId },
    });
    expect(orphanCount).toBe(0);
  });

  it('rejects unsupported platform value via marketplace_platform enum in raw SQL', async () => {
    const user = await createTestUser('enum');
    const watcherId = randomUUID();

    await expect(
      prisma.$executeRaw`
        INSERT INTO "watchers" ("id", "user_id", "name", "platform", "updated_at")
        VALUES (${watcherId}::uuid, ${user.id}::uuid, 'Invalid platform', 'ALLEGRO'::marketplace_platform, NOW())
      `,
    ).rejects.toThrow();

    const watcherCount = await prisma.watcher.count({
      where: { id: watcherId },
    });
    expect(watcherCount).toBe(0);
  });

  it('cascades Watcher deletion for User A without affecting User B', async () => {
    const userA = await createTestUser('cascade-a');
    const userB = await createTestUser('cascade-b');

    await prisma.watcher.createMany({
      data: [
        {
          userId: userA.id,
          name: 'User A OLX',
          platform: MarketplacePlatform.OLX,
          query: 'laptop',
        },
        {
          userId: userA.id,
          name: 'User A Vinted',
          platform: MarketplacePlatform.VINTED,
          query: 'buty',
        },
        {
          userId: userB.id,
          name: 'User B OLX',
          platform: MarketplacePlatform.OLX,
          query: 'monitor',
        },
      ],
    });

    await prisma.user.delete({ where: { id: userA.id } });

    const deletedUserA = await prisma.user.findUnique({
      where: { id: userA.id },
    });
    const userAWatchersCount = await prisma.watcher.count({
      where: { userId: userA.id },
    });

    const persistedUserB = await prisma.user.findUnique({
      where: { id: userB.id },
      include: { watchers: true },
    });

    expect(deletedUserA).toBeNull();
    expect(userAWatchersCount).toBe(0);
    expect(persistedUserB).not.toBeNull();
    expect(persistedUserB?.watchers).toHaveLength(1);
    expect(persistedUserB?.watchers[0]?.name).toBe('User B OLX');
  });

  it('contains only expected tables in public schema (no Listing or PriceHistory)', async () => {
    const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `;

    const tableNames = tables.map((row) => row.table_name);

    expect(tableNames).toContain('users');
    expect(tableNames).toContain('watchers');
    expect(tableNames).toContain('refresh_tokens');
    expect(tableNames).toContain('_prisma_migrations');

    expect(tableNames).not.toContain('Listing');
    expect(tableNames).not.toContain('listings');
    expect(tableNames).not.toContain('PriceHistory');
    expect(tableNames).not.toContain('price_history');
  });

  describe('RefreshToken model and constraints (REQ-DB-07)', () => {
    function uniqueTokenHash(prefix = 'hash'): string {
      return `${prefix}-${randomUUID()}-${randomUUID()}`.slice(0, 64);
    }

    function futureDate(hoursAhead = 24): Date {
      return new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
    }

    it('stores multiple refresh tokens for one User with revokedAt=null by default', async () => {
      const user = await createTestUser('rt-multi');

      const token1 = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: uniqueTokenHash('rt1'),
          expiresAt: futureDate(24),
        },
      });
      const token2 = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: uniqueTokenHash('rt2'),
          expiresAt: futureDate(48),
        },
      });

      expect(token1.id).toMatch(UUID_REGEX);
      expect(token1.revokedAt).toBeNull();
      expect(token1.replacedById).toBeNull();
      expect(token1.createdAt).toBeInstanceOf(Date);

      expect(token2.id).toMatch(UUID_REGEX);
      expect(token2.revokedAt).toBeNull();
      expect(token2.replacedById).toBeNull();
      expect(token2.createdAt).toBeInstanceOf(Date);

      const userWithTokens = await prisma.user.findUnique({
        where: { id: user.id },
        include: { refreshTokens: true },
      });

      expect(userWithTokens?.refreshTokens).toHaveLength(2);
    });

    it('rejects duplicate tokenHash with Prisma P2002 and keeps original record', async () => {
      const user = await createTestUser('rt-dup');
      const tokenHash = uniqueTokenHash('dup');

      const original = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: futureDate(24),
        },
      });

      let caughtError: unknown;
      try {
        await prisma.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt: futureDate(48),
          },
        });
      } catch (error) {
        caughtError = error;
      }

      expect(caughtError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
      expect((caughtError as Prisma.PrismaClientKnownRequestError).code).toBe(
        'P2002',
      );

      const persisted = await prisma.refreshToken.findUnique({
        where: { tokenHash },
      });
      expect(persisted?.id).toBe(original.id);
    });

    it('rejects RefreshToken for non-existent userId with Prisma P2003 and leaves no orphan', async () => {
      const missingUserId = randomUUID();

      let caughtError: unknown;
      try {
        await prisma.refreshToken.create({
          data: {
            userId: missingUserId,
            tokenHash: uniqueTokenHash('orphan'),
            expiresAt: futureDate(24),
          },
        });
      } catch (error) {
        caughtError = error;
      }

      expect(caughtError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
      expect((caughtError as Prisma.PrismaClientKnownRequestError).code).toBe(
        'P2003',
      );

      const orphanCount = await prisma.refreshToken.count({
        where: { userId: missingUserId },
      });
      expect(orphanCount).toBe(0);
    });

    it('cascades RefreshToken deletion for User A without affecting User B', async () => {
      const userA = await createTestUser('rt-cascade-a');
      const userB = await createTestUser('rt-cascade-b');
      const userBHash = uniqueTokenHash('keep');

      await prisma.refreshToken.createMany({
        data: [
          {
            userId: userA.id,
            tokenHash: uniqueTokenHash('del1'),
            expiresAt: futureDate(24),
          },
          {
            userId: userA.id,
            tokenHash: uniqueTokenHash('del2'),
            expiresAt: futureDate(24),
          },
          {
            userId: userB.id,
            tokenHash: userBHash,
            expiresAt: futureDate(24),
          },
        ],
      });

      await prisma.user.delete({ where: { id: userA.id } });

      const userATokenCount = await prisma.refreshToken.count({
        where: { userId: userA.id },
      });
      const userBTokens = await prisma.refreshToken.findMany({
        where: { userId: userB.id },
      });

      expect(userATokenCount).toBe(0);
      expect(userBTokens).toHaveLength(1);
      expect(userBTokens[0]?.tokenHash).toBe(userBHash);
    });

    it('marks rotation with revokedAt and replacedById, enforces unique replacedById, and sets null on successor delete', async () => {
      const user = await createTestUser('rt-rotate');

      const token1 = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: uniqueTokenHash('rot1'),
          expiresAt: futureDate(24),
        },
      });
      const token2 = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: uniqueTokenHash('rot2'),
          expiresAt: futureDate(48),
        },
      });
      const token3 = await prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: uniqueTokenHash('rot3'),
          expiresAt: futureDate(48),
        },
      });

      const revokedAt = new Date();
      const rotated = await prisma.refreshToken.update({
        where: { id: token1.id },
        data: {
          revokedAt,
          replacedById: token2.id,
        },
      });

      expect(rotated.revokedAt).toEqual(revokedAt);
      expect(rotated.replacedById).toBe(token2.id);

      let uniqueError: unknown;
      try {
        await prisma.refreshToken.update({
          where: { id: token3.id },
          data: {
            revokedAt,
            replacedById: token2.id,
          },
        });
      } catch (error) {
        uniqueError = error;
      }

      expect(uniqueError).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
      expect((uniqueError as Prisma.PrismaClientKnownRequestError).code).toBe(
        'P2002',
      );

      await prisma.refreshToken.delete({ where: { id: token2.id } });

      const afterSuccessorDelete = await prisma.refreshToken.findUnique({
        where: { id: token1.id },
      });
      expect(afterSuccessorDelete).not.toBeNull();
      expect(afterSuccessorDelete?.revokedAt).toEqual(revokedAt);
      expect(afterSuccessorDelete?.replacedById).toBeNull();
    });

    it('has indexes covering user_id, revoked_at, and expires_at on refresh_tokens', async () => {
      const indexes = await prisma.$queryRaw<Array<{ indexdef: string }>>`
        SELECT indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename = 'refresh_tokens'
      `;

      const defs = indexes.map((row) => row.indexdef);

      expect(
        defs.some(
          (def) =>
            def.includes('(user_id, revoked_at)') ||
            def.includes('(user_id,revoked_at)'),
        ),
      ).toBe(true);
      expect(
        defs.some(
          (def) =>
            def.includes('(user_id, expires_at)') ||
            def.includes('(user_id,expires_at)'),
        ),
      ).toBe(true);
      expect(defs.some((def) => def.includes('(token_hash)'))).toBe(true);
      expect(defs.some((def) => def.includes('(replaced_by_id)'))).toBe(true);
    });
  });
});

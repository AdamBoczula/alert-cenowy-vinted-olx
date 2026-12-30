import {
  ConflictException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import type { PasswordService } from './password.service';
import type { TokenService } from './token.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_AT = new Date('2026-01-01T12:00:00.000Z');
const FUTURE_EXPIRY = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
const PAST_EXPIRY = new Date(Date.now() - 60 * 1000);

function createMocks() {
  const tx = {
    user: {
      create: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
      cb(tx),
    ),
  };

  const passwordService: jest.Mocked<PasswordService> = {
    hash: jest.fn(),
    verify: jest.fn(),
    verifyDummy: jest.fn(),
  } as unknown as jest.Mocked<PasswordService>;

  const tokenService: jest.Mocked<TokenService> = {
    issueTokenPair: jest.fn(),
    verifyAccessToken: jest.fn(),
    verifyRefreshToken: jest.fn(),
    hashRefreshToken: jest.fn((t: string) => `hash-${t}`),
  } as unknown as jest.Mocked<TokenService>;

  const service = new AuthService(
    prisma as unknown as PrismaService,
    passwordService,
    tokenService,
  );

  return { service, prisma, tx, passwordService, tokenService };
}

describe('AuthService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('register', () => {
    it('normalizes email, hashes password, creates user + refreshToken atomically and returns AuthSessionResult without passwordHash', async () => {
      const { service, tx, passwordService, tokenService } = createMocks();
      passwordService.hash.mockResolvedValue('$argon2id$hashed');
      tx.user.create.mockResolvedValue({
        id: USER_ID,
        email: 'jan@example.com',
        createdAt: CREATED_AT,
      });
      tokenService.issueTokenPair.mockResolvedValue({
        accessToken: 'at-1',
        refreshToken: 'rt-1',
        refreshExpiresAt: FUTURE_EXPIRY,
      });
      tx.refreshToken.create.mockResolvedValue({ id: 'rt-id-1' });

      const result = await service.register({
        email: '  JAN@Example.COM ',
        password: 'BezpieczneHaslo123',
      });

      expect(passwordService.hash).toHaveBeenCalledWith('BezpieczneHaslo123');
      expect(tx.user.create).toHaveBeenCalledWith({
        data: { email: 'jan@example.com', passwordHash: '$argon2id$hashed' },
        select: { id: true, email: true, createdAt: true },
      });
      expect(tx.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId: USER_ID,
          tokenHash: 'hash-rt-1',
          expiresAt: FUTURE_EXPIRY,
        },
      });
      expect(result).toEqual({
        user: {
          id: USER_ID,
          email: 'jan@example.com',
          createdAt: CREATED_AT.toISOString(),
        },
        accessToken: 'at-1',
        refreshToken: 'rt-1',
        refreshExpiresAt: FUTURE_EXPIRY,
      });
      expect('passwordHash' in result.user).toBe(false);
    });

    it('maps Prisma P2002 unique constraint error to ConflictException', async () => {
      const { service, tx, passwordService } = createMocks();
      passwordService.hash.mockResolvedValue('$argon2id$hashed');
      tx.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.1',
        }),
      );

      await expect(
        service.register({
          email: 'jan@example.com',
          password: 'BezpieczneHaslo123',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('returns AuthSessionResult and creates a new refresh token without revoking existing sessions', async () => {
      const { service, prisma, passwordService, tokenService } = createMocks();
      prisma.user.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'jan@example.com',
        passwordHash: '$argon2id$hashed',
        createdAt: CREATED_AT,
      });
      passwordService.verify.mockResolvedValue(true);
      tokenService.issueTokenPair.mockResolvedValue({
        accessToken: 'at-2',
        refreshToken: 'rt-2',
        refreshExpiresAt: FUTURE_EXPIRY,
      });

      const result = await service.login({
        email: '  JAN@Example.com ',
        password: 'BezpieczneHaslo123',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'jan@example.com' },
        select: { id: true, email: true, passwordHash: true, createdAt: true },
      });
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(prisma.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId: USER_ID,
          tokenHash: 'hash-rt-2',
          expiresAt: FUTURE_EXPIRY,
        },
      });
      expect(result.accessToken).toBe('at-2');
      expect(result.refreshToken).toBe('rt-2');
      expect('passwordHash' in result.user).toBe(false);
    });

    it('calls verifyDummy when user does not exist and returns identical generic error message as wrong password', async () => {
      const { service, prisma, passwordService } = createMocks();

      prisma.user.findUnique.mockResolvedValueOnce(null);
      passwordService.verifyDummy.mockResolvedValue(false);
      let missingUserError: unknown;
      try {
        await service.login({
          email: 'missing@example.com',
          password: 'WrongPassword',
        });
      } catch (err) {
        missingUserError = err;
      }

      prisma.user.findUnique.mockResolvedValueOnce({
        id: USER_ID,
        email: 'jan@example.com',
        passwordHash: '$argon2id$hashed',
        createdAt: CREATED_AT,
      });
      passwordService.verify.mockResolvedValueOnce(false);
      let wrongPasswordError: unknown;
      try {
        await service.login({
          email: 'jan@example.com',
          password: 'WrongPassword',
        });
      } catch (err) {
        wrongPasswordError = err;
      }

      expect(passwordService.verifyDummy).toHaveBeenCalledWith('WrongPassword');
      expect(missingUserError).toBeInstanceOf(UnauthorizedException);
      expect(wrongPasswordError).toBeInstanceOf(UnauthorizedException);
      expect((missingUserError as UnauthorizedException).message).toBe(
        (wrongPasswordError as UnauthorizedException).message,
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rotates an active refresh token atomically', async () => {
      const { service, tx, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      tx.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: FUTURE_EXPIRY,
        revokedAt: null,
        replacedById: null,
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });
      tokenService.issueTokenPair.mockResolvedValue({
        accessToken: 'at-new',
        refreshToken: 'rt-new',
        refreshExpiresAt: FUTURE_EXPIRY,
      });
      tx.refreshToken.create.mockResolvedValue({ id: 'rt-id-2' });
      tx.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.refresh('rt-old');

      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'rt-id-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date, replacedById: 'rt-id-2' },
      });
      expect(result.refreshToken).toBe('rt-new');
      expect(result.accessToken).toBe('at-new');
    });

    it('commits revocation of all active sessions BEFORE throwing UnauthorizedException on reuse detection and logs without sensitive data', async () => {
      const { service, prisma, tx, tokenService } = createMocks();
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      tx.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: FUTURE_EXPIRY,
        revokedAt: new Date(),
        replacedById: 'rt-id-2',
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });
      tx.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await expect(service.refresh('sensitive-raw-rt-secret')).rejects.toThrow(
        UnauthorizedException,
      );

      // Transaction resolved (committed) rather than throwing inside callback.
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      await expect(prisma.$transaction.mock.results[0].value).resolves.toEqual({
        status: 'reuse_detected',
      });
      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logMessage = String(warnSpy.mock.calls[0][0]);
      expect(logMessage).not.toContain('sensitive-raw-rt-secret');
      expect(logMessage).not.toContain('jan@example.com');
      expect(logMessage).not.toContain('hash-');
    });

    it('rejects a logged-out token (replacedById === null) without revoking other sessions', async () => {
      const { service, tx, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      tx.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: FUTURE_EXPIRY,
        revokedAt: new Date(),
        replacedById: null,
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });

      await expect(service.refresh('rt-logged-out')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('rejects missing, mismatched-user, or expired refresh tokens', async () => {
      const { service, tx, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });

      tx.refreshToken.findUnique.mockResolvedValueOnce(null);
      await expect(service.refresh('rt-missing')).rejects.toThrow(
        UnauthorizedException,
      );

      tx.refreshToken.findUnique.mockResolvedValueOnce({
        id: 'rt-id-1',
        userId: 'other-user-id',
        expiresAt: FUTURE_EXPIRY,
        revokedAt: null,
        replacedById: null,
        user: {
          id: 'other-user-id',
          email: 'other@example.com',
          createdAt: CREATED_AT,
        },
      });
      await expect(service.refresh('rt-wrong-user')).rejects.toThrow(
        UnauthorizedException,
      );

      tx.refreshToken.findUnique.mockResolvedValueOnce({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: PAST_EXPIRY,
        revokedAt: null,
        replacedById: null,
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });
      await expect(service.refresh('rt-expired')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rolls back nextToken and revokes all user sessions when concurrent rotation wins (count === 0 and replacedById is set)', async () => {
      const { service, prisma, tx, tokenService } = createMocks();
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      tx.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: FUTURE_EXPIRY,
        revokedAt: null,
        replacedById: null,
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });
      tokenService.issueTokenPair.mockResolvedValue({
        accessToken: 'at-race',
        refreshToken: 'rt-race',
        refreshExpiresAt: FUTURE_EXPIRY,
      });
      tx.refreshToken.create.mockResolvedValue({ id: 'rt-id-race' });
      tx.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      prisma.refreshToken.findUnique.mockResolvedValue({
        replacedById: 'rt-winner-id',
      });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.refresh('rt-concurrent')).rejects.toThrow(
        UnauthorizedException,
      );

      // Transaction rejected to roll back nextToken.
      await expect(prisma.$transaction.mock.results[0].value).rejects.toThrow(
        'Refresh token rotation conflict',
      );
      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { id: 'rt-id-1' },
        select: { replacedById: true },
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it('rolls back nextToken without revoking other sessions when concurrent logout won (replacedById is null)', async () => {
      const { service, prisma, tx, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      tx.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-id-1',
        userId: USER_ID,
        expiresAt: FUTURE_EXPIRY,
        revokedAt: null,
        replacedById: null,
        user: { id: USER_ID, email: 'jan@example.com', createdAt: CREATED_AT },
      });
      tokenService.issueTokenPair.mockResolvedValue({
        accessToken: 'at-race',
        refreshToken: 'rt-race',
        refreshExpiresAt: FUTURE_EXPIRY,
      });
      tx.refreshToken.create.mockResolvedValue({ id: 'rt-id-race' });
      tx.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      prisma.refreshToken.findUnique.mockResolvedValue({ replacedById: null });

      await expect(service.refresh('rt-race-logout')).rejects.toThrow(
        UnauthorizedException,
      );

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes only the active matching refresh token without setting replacedById', async () => {
      const { service, prisma, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockResolvedValue({
        sub: USER_ID,
        type: 'refresh',
        jti: 'jti-1',
        iat: 1,
        exp: 2,
      });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.logout('rt-active')).resolves.toBeUndefined();
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: 'hash-rt-active', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });

    it('is idempotent and ignores invalid tokens without throwing', async () => {
      const { service, prisma, tokenService } = createMocks();
      tokenService.verifyRefreshToken.mockRejectedValue(
        new UnauthorizedException('invalid'),
      );

      await expect(service.logout('invalid-jwt')).resolves.toBeUndefined();
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});

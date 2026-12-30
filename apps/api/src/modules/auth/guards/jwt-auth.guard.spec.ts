import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import type { TokenService } from '../token.service';
import type { AuthenticatedRequest } from '../types/authenticated-request';
import { JwtAuthGuard } from './jwt-auth.guard';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_AT = new Date('2026-01-01T12:00:00.000Z');

function createContext(
  request: Partial<AuthenticatedRequest>,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  let tokenService: jest.Mocked<Pick<TokenService, 'verifyAccessToken'>>;
  let prismaFindUnique: jest.Mock;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    tokenService = {
      verifyAccessToken: jest.fn(),
    };
    prismaFindUnique = jest.fn();
    const prisma = {
      user: { findUnique: prismaFindUnique },
    } as unknown as PrismaService;

    guard = new JwtAuthGuard(tokenService as unknown as TokenService, prisma);
  });

  it('attaches AuthUser without passwordHash when token and user are valid', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({
      sub: USER_ID,
      email: 'jan@example.com',
      type: 'access',
      jti: 'jti-1',
      iat: 1,
      exp: 2,
    });
    prismaFindUnique.mockResolvedValue({
      id: USER_ID,
      email: 'jan@example.com',
      createdAt: CREATED_AT,
    });

    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer valid-access-token' },
    };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(tokenService.verifyAccessToken).toHaveBeenCalledWith(
      'valid-access-token',
    );
    expect(prismaFindUnique).toHaveBeenCalledWith({
      where: { id: USER_ID },
      select: { id: true, email: true, createdAt: true },
    });
    expect(request.user).toEqual({
      id: USER_ID,
      email: 'jan@example.com',
      createdAt: CREATED_AT.toISOString(),
    });
    expect('passwordHash' in (request.user ?? {})).toBe(false);
  });

  it('rejects missing, malformed, wrong-scheme, or empty Bearer headers', async () => {
    const badHeaders: Array<string | undefined> = [
      undefined,
      '',
      'Basic abc123',
      'Bearer',
      'Bearer   ',
      'Bearer token extra',
      'bearer token',
    ];

    for (const authorization of badHeaders) {
      const request: Partial<AuthenticatedRequest> = {
        headers: authorization === undefined ? {} : { authorization },
      };
      await expect(guard.canActivate(createContext(request))).rejects.toThrow(
        UnauthorizedException,
      );
    }

    expect(tokenService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects when TokenService rejects (expired, bad signature, or refresh token)', async () => {
    tokenService.verifyAccessToken.mockRejectedValue(
      new UnauthorizedException('Invalid or expired access token'),
    );

    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer refresh-or-bad-token' },
    };

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prismaFindUnique).not.toHaveBeenCalled();
  });

  it('rejects non-UUID sub claim before querying Prisma', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({
      sub: 'not-a-uuid',
      email: 'jan@example.com',
      type: 'access',
      jti: 'jti-1',
      iat: 1,
      exp: 2,
    });

    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer bad-sub-token' },
    };

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prismaFindUnique).not.toHaveBeenCalled();
  });

  it('rejects when user no longer exists in database', async () => {
    tokenService.verifyAccessToken.mockResolvedValue({
      sub: USER_ID,
      email: 'jan@example.com',
      type: 'access',
      jti: 'jti-1',
      iat: 1,
      exp: 2,
    });
    prismaFindUnique.mockResolvedValue(null);

    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer deleted-user-token' },
    };

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });
});

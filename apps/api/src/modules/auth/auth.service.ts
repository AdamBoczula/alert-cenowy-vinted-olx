import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '@alert-cenowy/shared';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import type { AuthSessionResult } from './types/auth-session';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
const INVALID_REFRESH_TOKEN_MESSAGE = 'Invalid or expired refresh token';
const EMAIL_CONFLICT_MESSAGE = 'An account with this email already exists';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  createdAt: true,
} as const;

type RefreshTxResult =
  | { status: 'rotated'; session: AuthSessionResult }
  | { status: 'reuse_detected' }
  | { status: 'invalid' };

class RefreshRotationConflictError extends Error {
  constructor(
    readonly tokenId: string,
    readonly userId: string,
  ) {
    super('Refresh token rotation conflict');
    this.name = 'RefreshRotationConflictError';
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toAuthUser(user: {
  id: string;
  email: string;
  createdAt: Date;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    createdAt: user.createdAt.toISOString(),
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthSessionResult> {
    const email = normalizeEmail(dto.email);
    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, passwordHash },
          select: PUBLIC_USER_SELECT,
        });

        const tokens = await this.tokenService.issueTokenPair(user);

        await tx.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash: this.tokenService.hashRefreshToken(tokens.refreshToken),
            expiresAt: tokens.refreshExpiresAt,
          },
        });

        return {
          user: toAuthUser(user),
          ...tokens,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(EMAIL_CONFLICT_MESSAGE);
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthSessionResult> {
    const email = normalizeEmail(dto.email);

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    if (!user) {
      await this.passwordService.verifyDummy(dto.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const isPasswordValid = await this.passwordService.verify(
      user.passwordHash,
      dto.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const tokens = await this.tokenService.issueTokenPair(user);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.tokenService.hashRefreshToken(tokens.refreshToken),
        expiresAt: tokens.refreshExpiresAt,
      },
    });

    return {
      user: toAuthUser(user),
      ...tokens,
    };
  }

  async refresh(refreshToken: string): Promise<AuthSessionResult> {
    const payload = await this.tokenService.verifyRefreshToken(refreshToken);
    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    const now = new Date();

    let result: RefreshTxResult;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.refreshToken.findUnique({
          where: { tokenHash },
          select: {
            id: true,
            userId: true,
            expiresAt: true,
            revokedAt: true,
            replacedById: true,
            user: { select: PUBLIC_USER_SELECT },
          },
        });

        if (!existing || existing.userId !== payload.sub) {
          return { status: 'invalid' };
        }

        if (existing.revokedAt !== null) {
          if (existing.replacedById !== null) {
            // Return instead of throwing so the revocation updateMany commits.
            await tx.refreshToken.updateMany({
              where: { userId: existing.userId, revokedAt: null },
              data: { revokedAt: now },
            });
            return { status: 'reuse_detected' };
          }
          return { status: 'invalid' };
        }

        if (existing.expiresAt.getTime() <= now.getTime()) {
          return { status: 'invalid' };
        }

        const tokens = await this.tokenService.issueTokenPair(existing.user);
        const nextToken = await tx.refreshToken.create({
          data: {
            userId: existing.userId,
            tokenHash: this.tokenService.hashRefreshToken(tokens.refreshToken),
            expiresAt: tokens.refreshExpiresAt,
          },
          select: { id: true },
        });

        const updated = await tx.refreshToken.updateMany({
          where: { id: existing.id, revokedAt: null },
          data: { revokedAt: now, replacedById: nextToken.id },
        });

        if (updated.count === 0) {
          // Throw to roll back nextToken, then inspect the winning state outside the transaction.
          throw new RefreshRotationConflictError(existing.id, existing.userId);
        }

        return {
          status: 'rotated',
          session: {
            user: toAuthUser(existing.user),
            ...tokens,
          },
        };
      });
    } catch (error) {
      if (error instanceof RefreshRotationConflictError) {
        const current = await this.prisma.refreshToken.findUnique({
          where: { id: error.tokenId },
          select: { replacedById: true },
        });
        if (current?.replacedById) {
          await this.prisma.refreshToken.updateMany({
            where: { userId: error.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          this.logger.warn(
            'Refresh token reuse detected; all active user sessions revoked',
          );
        }
        throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
      }
      throw error;
    }

    if (result.status === 'reuse_detected') {
      this.logger.warn(
        'Refresh token reuse detected; all active user sessions revoked',
      );
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
    }

    if (result.status === 'invalid') {
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
    }

    return result.session;
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      await this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      return;
    }

    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

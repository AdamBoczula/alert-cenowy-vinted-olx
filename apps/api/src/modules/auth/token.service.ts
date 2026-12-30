import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import type { IssuedTokenPair } from './types/auth-session';
import type {
  AccessTokenPayload,
  RefreshTokenPayload,
} from './types/jwt-payload';

const JWT_ALGORITHM = 'HS256' as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function hasValidNumericClaims(record: Record<string, unknown>): boolean {
  return (
    typeof record.iat === 'number' &&
    Number.isFinite(record.iat) &&
    typeof record.exp === 'number' &&
    Number.isFinite(record.exp)
  );
}

function isAccessTokenPayload(value: unknown): value is AccessTokenPayload {
  return (
    isRecord(value) &&
    typeof value.sub === 'string' &&
    typeof value.email === 'string' &&
    value.type === 'access' &&
    typeof value.jti === 'string' &&
    hasValidNumericClaims(value)
  );
}

function isRefreshTokenPayload(value: unknown): value is RefreshTokenPayload {
  return (
    isRecord(value) &&
    typeof value.sub === 'string' &&
    value.type === 'refresh' &&
    typeof value.jti === 'string' &&
    hasValidNumericClaims(value)
  );
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async issueTokenPair(user: {
    id: string;
    email: string;
  }): Promise<IssuedTokenPair> {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          type: 'access',
          jti: randomUUID(),
        },
        {
          secret: this.config.accessSecret,
          algorithm: JWT_ALGORITHM,
          expiresIn: this.config.accessExpiresIn,
        },
      ),
      this.jwtService.signAsync(
        {
          sub: user.id,
          type: 'refresh',
          jti: randomUUID(),
        },
        {
          secret: this.config.refreshSecret,
          algorithm: JWT_ALGORITHM,
          expiresIn: this.config.refreshExpiresIn,
        },
      ),
    ]);

    const decoded: unknown = this.jwtService.decode(refreshToken);
    if (!isRefreshTokenPayload(decoded)) {
      throw new Error('Failed to decode newly issued refresh token');
    }

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: new Date(decoded.exp * 1000),
    };
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const payload: unknown = await this.jwtService.verifyAsync(token, {
        secret: this.config.accessSecret,
        algorithms: [JWT_ALGORITHM],
      });

      if (!isAccessTokenPayload(payload)) {
        throw new UnauthorizedException('Invalid or expired access token');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    try {
      const payload: unknown = await this.jwtService.verifyAsync(token, {
        secret: this.config.refreshSecret,
        algorithms: [JWT_ALGORITHM],
      });

      if (!isRefreshTokenPayload(payload)) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}

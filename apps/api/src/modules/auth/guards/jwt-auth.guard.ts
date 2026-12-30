import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TokenService } from '../token.service';
import type { AuthenticatedRequest } from '../types/authenticated-request';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BEARER_HEADER_PATTERN = /^Bearer\s+(\S+)$/;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request.headers.authorization);

    const payload = await this.tokenService.verifyAccessToken(token);
    if (!UUID_PATTERN.test(payload.sub)) {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, createdAt: true },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    request.user = {
      id: user.id,
      email: user.email,
      createdAt: user.createdAt.toISOString(),
    };

    return true;
  }

  private extractBearerToken(authorization: string | undefined): string {
    if (typeof authorization !== 'string') {
      throw new UnauthorizedException(
        'Missing or invalid authorization header',
      );
    }

    const match = BEARER_HEADER_PATTERN.exec(authorization.trim());
    if (!match) {
      throw new UnauthorizedException(
        'Missing or invalid authorization header',
      );
    }

    return match[1];
  }
}

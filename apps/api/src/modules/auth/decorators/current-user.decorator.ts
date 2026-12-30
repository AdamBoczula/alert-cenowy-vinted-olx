import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '@alert-cenowy/shared';
import type { AuthenticatedRequest } from '../types/authenticated-request';

export function getCurrentUserFromContext(ctx: ExecutionContext): AuthUser {
  const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!request.user) {
    throw new UnauthorizedException('Authentication required');
  }
  return request.user;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser =>
    getCurrentUserFromContext(ctx),
);

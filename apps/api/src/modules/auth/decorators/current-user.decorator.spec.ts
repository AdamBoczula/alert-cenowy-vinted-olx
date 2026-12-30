import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '@alert-cenowy/shared';
import type { AuthenticatedRequest } from '../types/authenticated-request';
import { getCurrentUserFromContext } from './current-user.decorator';

function createContext(
  request: Partial<AuthenticatedRequest>,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('CurrentUser decorator', () => {
  it('returns request.user when present', () => {
    const user: AuthUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'jan@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    expect(getCurrentUserFromContext(createContext({ user }))).toEqual(user);
  });

  it('throws UnauthorizedException when request.user is missing', () => {
    expect(() => getCurrentUserFromContext(createContext({}))).toThrow(
      UnauthorizedException,
    );
  });
});

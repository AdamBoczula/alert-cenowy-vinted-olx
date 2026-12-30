import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getAuthConfig } from './auth.config';
import { TokenService } from './token.service';

const ACCESS_SECRET = 'access-secret-value-at-least-32-chars-1';
const REFRESH_SECRET = 'refresh-secret-value-at-least-32-chars-2';
const FOREIGN_SECRET = 'foreign-secret-value-at-least-32-chars-3';

const TEST_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'jan@example.com',
};

function createService(overrides: Record<string, unknown> = {}): TokenService {
  const configService = new ConfigService({
    JWT_ACCESS_SECRET: ACCESS_SECRET,
    JWT_REFRESH_SECRET: REFRESH_SECRET,
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
    ...overrides,
  });

  return new TokenService(new JwtService({}), getAuthConfig(configService));
}

describe('TokenService', () => {
  it('issues distinct access and refresh tokens with expected claims and TTL ordering', async () => {
    const service = createService();
    const pair = await service.issueTokenPair(TEST_USER);

    expect(pair.accessToken).not.toBe(pair.refreshToken);

    const accessPayload = await service.verifyAccessToken(pair.accessToken);
    const refreshPayload = await service.verifyRefreshToken(pair.refreshToken);

    expect(accessPayload.sub).toBe(TEST_USER.id);
    expect(accessPayload.email).toBe(TEST_USER.email);
    expect(accessPayload.type).toBe('access');
    expect(typeof accessPayload.jti).toBe('string');
    expect(accessPayload.jti.length).toBeGreaterThan(0);

    expect(refreshPayload.sub).toBe(TEST_USER.id);
    expect(refreshPayload.type).toBe('refresh');
    expect(typeof refreshPayload.jti).toBe('string');
    expect(refreshPayload.jti).not.toBe(accessPayload.jti);

    expect(refreshPayload.exp - refreshPayload.iat).toBeGreaterThan(
      accessPayload.exp - accessPayload.iat,
    );
    expect(pair.refreshExpiresAt.getTime()).toBe(refreshPayload.exp * 1000);
  });

  it('produces unique jti and token hashes across back-to-back calls', async () => {
    const service = createService();
    const first = await service.issueTokenPair(TEST_USER);
    const second = await service.issueTokenPair(TEST_USER);

    expect(first.refreshToken).not.toBe(second.refreshToken);
    expect(service.hashRefreshToken(first.refreshToken)).not.toBe(
      service.hashRefreshToken(second.refreshToken),
    );
  });

  it('rejects using accessToken as refreshToken and vice versa', async () => {
    const service = createService();
    const pair = await service.issueTokenPair(TEST_USER);

    await expect(service.verifyRefreshToken(pair.accessToken)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(service.verifyAccessToken(pair.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects tokens signed with foreign secret, tampered payload, or expired exp', async () => {
    const service = createService();
    const jwtHelper = new JwtService({});

    const foreignAccess = await jwtHelper.signAsync(
      { sub: TEST_USER.id, email: TEST_USER.email, type: 'access', jti: '1' },
      { secret: FOREIGN_SECRET, algorithm: 'HS256', expiresIn: '15m' },
    );
    await expect(service.verifyAccessToken(foreignAccess)).rejects.toThrow(
      UnauthorizedException,
    );

    const foreignRefresh = await jwtHelper.signAsync(
      { sub: TEST_USER.id, type: 'refresh', jti: '2' },
      { secret: FOREIGN_SECRET, algorithm: 'HS256', expiresIn: '7d' },
    );
    await expect(service.verifyRefreshToken(foreignRefresh)).rejects.toThrow(
      UnauthorizedException,
    );

    const pair = await service.issueTokenPair(TEST_USER);
    const [header, payload, signature] = pair.accessToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
        sub: '22222222-2222-4222-8222-222222222222',
      }),
    ).toString('base64url');
    await expect(
      service.verifyAccessToken(`${header}.${tamperedPayload}.${signature}`),
    ).rejects.toThrow(UnauthorizedException);

    const expiredAccess = await jwtHelper.signAsync(
      { sub: TEST_USER.id, email: TEST_USER.email, type: 'access', jti: '3' },
      { secret: ACCESS_SECRET, algorithm: 'HS256', expiresIn: -10 },
    );
    await expect(service.verifyAccessToken(expiredAccess)).rejects.toThrow(
      UnauthorizedException,
    );

    const expiredRefresh = await jwtHelper.signAsync(
      { sub: TEST_USER.id, type: 'refresh', jti: '4' },
      { secret: REFRESH_SECRET, algorithm: 'HS256', expiresIn: -10 },
    );
    await expect(service.verifyRefreshToken(expiredRefresh)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects tokens with mismatched type claim even when signed with the right secret', async () => {
    const service = createService();
    const jwtHelper = new JwtService({});

    const wrongTypeAccess = await jwtHelper.signAsync(
      { sub: TEST_USER.id, email: TEST_USER.email, type: 'refresh', jti: '1' },
      { secret: ACCESS_SECRET, algorithm: 'HS256', expiresIn: '15m' },
    );
    await expect(service.verifyAccessToken(wrongTypeAccess)).rejects.toThrow(
      UnauthorizedException,
    );

    const wrongTypeRefresh = await jwtHelper.signAsync(
      { sub: TEST_USER.id, type: 'access', jti: '2' },
      { secret: REFRESH_SECRET, algorithm: 'HS256', expiresIn: '7d' },
    );
    await expect(service.verifyRefreshToken(wrongTypeRefresh)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('computes a deterministic 64-character lowercase SHA-256 hex hash', () => {
    const service = createService();
    const hash1 = service.hashRefreshToken('sample-refresh-token');
    const hash2 = service.hashRefreshToken('sample-refresh-token');
    const hash3 = service.hashRefreshToken('other-refresh-token');

    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });
});

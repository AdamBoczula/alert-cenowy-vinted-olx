import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { AUTH_CONFIG, type AuthConfig, validateAuthEnv } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

describe('AuthModule', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(32);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(32);
    process.env.AUTH_COOKIE_SECURE = 'false';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('exports JwtAuthGuard, TokenService and AUTH_CONFIG (not PasswordService)', () => {
    const exportsMetadata = Reflect.getMetadata(
      MODULE_METADATA.EXPORTS,
      AuthModule,
    ) as unknown[];

    expect(exportsMetadata).toEqual([JwtAuthGuard, TokenService, AUTH_CONFIG]);
    expect(exportsMetadata).not.toContain(PasswordService);
    expect(exportsMetadata).not.toContain(AuthService);
  });

  it('resolves all auth providers and controller via NestJS DI', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: validateAuthEnv,
        }),
        AuthModule,
      ],
    })
      .useMocker((token) => {
        if (token === PrismaService) {
          return {
            user: { findUnique: jest.fn() },
            refreshToken: {
              create: jest.fn(),
              findUnique: jest.fn(),
              updateMany: jest.fn(),
            },
            $transaction: jest.fn(),
          };
        }
        return undefined;
      })
      .compile();

    expect(moduleRef.get(AuthController)).toBeInstanceOf(AuthController);
    expect(moduleRef.get(AuthService)).toBeInstanceOf(AuthService);
    expect(moduleRef.get(PasswordService)).toBeInstanceOf(PasswordService);
    expect(moduleRef.get(TokenService)).toBeInstanceOf(TokenService);
    expect(moduleRef.get(JwtAuthGuard)).toBeInstanceOf(JwtAuthGuard);
    expect(moduleRef.get<AuthConfig>(AUTH_CONFIG)).toMatchObject({
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
    });

    await moduleRef.close();
  });
});

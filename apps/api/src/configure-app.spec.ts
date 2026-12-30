import {
  BadRequestException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsString } from 'class-validator';
import { configureApp } from './configure-app';
import { AUTH_CONFIG, type AuthConfig } from './modules/auth/auth.config';

class SampleDto {
  @IsString()
  password: string;
}

describe('configureApp', () => {
  it('sets api prefix, cookieParser middleware, CORS with credentials and explicit origins (no wildcard), and strict ValidationPipe', async () => {
    const configService = new ConfigService({
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      AUTH_COOKIE_SECURE: 'false',
      CORS_ORIGIN: 'http://localhost:5173, https://app.example.com',
    });

    const useMock = jest.fn();
    const enableCorsMock = jest.fn();
    const useGlobalPipesMock = jest.fn();

    const app = {
      get: jest.fn((token: unknown) => {
        if (token === AUTH_CONFIG) {
          throw new Error('AUTH_CONFIG not registered');
        }
        return configService;
      }),
      setGlobalPrefix: jest.fn(),
      use: useMock,
      enableCors: enableCorsMock,
      useGlobalPipes: useGlobalPipesMock,
    } as unknown as INestApplication;

    configureApp(app);

    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api');
    expect(useMock).toHaveBeenCalledTimes(1);
    const [middleware] = useMock.mock.calls[0] as [unknown];
    expect(typeof middleware).toBe('function');

    expect(enableCorsMock).toHaveBeenCalledWith({
      origin: ['http://localhost:5173', 'https://app.example.com'],
      credentials: true,
    });
    const [corsArg] = enableCorsMock.mock.calls[0] as [
      { origin: string[]; credentials: boolean },
    ];
    expect(corsArg.origin).not.toContain('*');

    expect(useGlobalPipesMock).toHaveBeenCalledTimes(1);
    const [pipe] = useGlobalPipesMock.mock.calls[0] as [ValidationPipe];
    expect(pipe).toBeInstanceOf(ValidationPipe);

    // Unknown property rejected (forbidNonWhitelisted + whitelist).
    await expect(
      pipe.transform(
        { password: 'valid', role: 'admin' },
        { type: 'body', metatype: SampleDto },
      ),
    ).rejects.toThrow(BadRequestException);

    // Non-string rejected (no enableImplicitConversion).
    await expect(
      pipe.transform(
        { password: 12345678 },
        { type: 'body', metatype: SampleDto },
      ),
    ).rejects.toThrow(BadRequestException);

    // Valid payload transformed to DTO instance.
    const parsed = (await pipe.transform(
      { password: 'valid' },
      { type: 'body', metatype: SampleDto },
    )) as SampleDto;
    expect(parsed).toBeInstanceOf(SampleDto);
    expect(parsed.password).toBe('valid');
  });

  it('prefers registered AUTH_CONFIG DI token without reparsing ConfigService', () => {
    const authConfig: AuthConfig = {
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
      accessExpiresIn: '15m',
      refreshExpiresIn: '7d',
      cookieSecure: false,
      corsOrigins: ['https://di.example.com'],
    };

    const getMock = jest.fn((token: unknown) => {
      if (token === AUTH_CONFIG) {
        return authConfig;
      }
      throw new Error('ConfigService should not be requested');
    });

    const app = {
      get: getMock,
      setGlobalPrefix: jest.fn(),
      use: jest.fn(),
      enableCors: jest.fn(),
      useGlobalPipes: jest.fn(),
    } as unknown as INestApplication;

    configureApp(app);

    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith(AUTH_CONFIG);
    expect(app.enableCors).toHaveBeenCalledWith({
      origin: ['https://di.example.com'],
      credentials: true,
    });
  });

  it('rejects wildcard CORS_ORIGIN fail-fast', () => {
    const configService = new ConfigService({
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      CORS_ORIGIN: '*',
    });

    const app = {
      get: jest.fn((token: unknown) => {
        if (token === AUTH_CONFIG) {
          throw new Error('AUTH_CONFIG not registered');
        }
        return configService;
      }),
      setGlobalPrefix: jest.fn(),
      use: jest.fn(),
      enableCors: jest.fn(),
      useGlobalPipes: jest.fn(),
    } as unknown as INestApplication;

    expect(() => configureApp(app)).toThrow(/CORS_ORIGIN/);
    expect(app.enableCors).not.toHaveBeenCalled();
  });
});

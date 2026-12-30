import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import { setupSwagger } from './swagger';

function createMockApp(env: Record<string, unknown>): INestApplication {
  const configService = new ConfigService(env);
  return {
    get: jest.fn((token: unknown) => {
      if (token === ConfigService) {
        return configService;
      }
      throw new Error(`Unexpected token: ${String(token)}`);
    }),
  } as unknown as INestApplication;
}

describe('setupSwagger', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns false and does not invoke SwaggerModule when SWAGGER_ENABLED=false', () => {
    const createDocumentSpy = jest.spyOn(SwaggerModule, 'createDocument');
    const setupSpy = jest.spyOn(SwaggerModule, 'setup');
    const app = createMockApp({
      NODE_ENV: 'development',
      SWAGGER_ENABLED: 'false',
    });

    expect(setupSwagger(app)).toBe(false);
    expect(createDocumentSpy).not.toHaveBeenCalled();
    expect(setupSpy).not.toHaveBeenCalled();
  });

  it('returns false and does not invoke SwaggerModule by default in production', () => {
    const createDocumentSpy = jest.spyOn(SwaggerModule, 'createDocument');
    const setupSpy = jest.spyOn(SwaggerModule, 'setup');
    const app = createMockApp({
      NODE_ENV: 'production',
    });

    expect(setupSwagger(app)).toBe(false);
    expect(createDocumentSpy).not.toHaveBeenCalled();
    expect(setupSpy).not.toHaveBeenCalled();
  });

  it('propagates configuration error when SWAGGER_ENABLED is invalid', () => {
    const createDocumentSpy = jest.spyOn(SwaggerModule, 'createDocument');
    const setupSpy = jest.spyOn(SwaggerModule, 'setup');
    const app = createMockApp({
      NODE_ENV: 'development',
      SWAGGER_ENABLED: 'yes',
    });

    expect(() => setupSwagger(app)).toThrow(
      'SWAGGER_ENABLED must be either "true" or "false"',
    );
    expect(createDocumentSpy).not.toHaveBeenCalled();
    expect(setupSpy).not.toHaveBeenCalled();
  });
});

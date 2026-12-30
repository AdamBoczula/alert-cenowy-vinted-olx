import {
  isSwaggerEnabled,
  parseSwaggerConfig,
  SWAGGER_BEARER_SECURITY_NAME,
  SWAGGER_COOKIE_SECURITY_NAME,
  SWAGGER_DOCS_PATH,
  SWAGGER_JSON_PATH,
} from './swagger.config';

describe('swagger.config', () => {
  it('exports expected OpenAPI path and security constants', () => {
    expect(SWAGGER_DOCS_PATH).toBe('docs');
    expect(SWAGGER_JSON_PATH).toBe('docs-json');
    expect(SWAGGER_BEARER_SECURITY_NAME).toBe('bearer');
    expect(SWAGGER_COOKIE_SECURITY_NAME).toBe('refresh_token');
  });

  describe('parseSwaggerConfig / isSwaggerEnabled', () => {
    it.each([
      { NODE_ENV: 'development' },
      { NODE_ENV: 'test' },
      { NODE_ENV: undefined },
      {},
      { NODE_ENV: 'development', SWAGGER_ENABLED: '' },
      { NODE_ENV: 'development', SWAGGER_ENABLED: '   ' },
    ])(
      'enables Swagger by default when NODE_ENV is not production (%j)',
      (env) => {
        expect(isSwaggerEnabled(env)).toBe(true);
        expect(parseSwaggerConfig(env)).toEqual({ enabled: true });
      },
    );

    it.each([
      { NODE_ENV: 'production' },
      { NODE_ENV: ' production ' },
      { NODE_ENV: 'production', SWAGGER_ENABLED: '' },
      { NODE_ENV: 'production', SWAGGER_ENABLED: '   ' },
    ])(
      'disables Swagger by default when NODE_ENV is production (%j)',
      (env) => {
        expect(isSwaggerEnabled(env)).toBe(false);
        expect(parseSwaggerConfig(env)).toEqual({ enabled: false });
      },
    );

    it('honors explicit SWAGGER_ENABLED=true even in production', () => {
      expect(
        isSwaggerEnabled({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }),
      ).toBe(true);
      expect(
        isSwaggerEnabled({ NODE_ENV: 'production', SWAGGER_ENABLED: ' true ' }),
      ).toBe(true);
    });

    it('honors explicit SWAGGER_ENABLED=false even outside production', () => {
      expect(
        isSwaggerEnabled({ NODE_ENV: 'development', SWAGGER_ENABLED: 'false' }),
      ).toBe(false);
      expect(
        isSwaggerEnabled({ NODE_ENV: 'test', SWAGGER_ENABLED: ' false ' }),
      ).toBe(false);
    });

    it.each(['yes', 'no', '1', '0', '123', 'TRUE', 'False'])(
      'fails fast for invalid SWAGGER_ENABLED value %j',
      (invalidValue) => {
        expect(() =>
          parseSwaggerConfig({
            NODE_ENV: 'development',
            SWAGGER_ENABLED: invalidValue,
          }),
        ).toThrow('SWAGGER_ENABLED must be either "true" or "false"');
      },
    );

    it('fails fast for non-string SWAGGER_ENABLED value', () => {
      expect(() =>
        parseSwaggerConfig({
          NODE_ENV: 'development',
          SWAGGER_ENABLED: true,
        }),
      ).toThrow('SWAGGER_ENABLED must be either "true" or "false"');
    });
  });
});

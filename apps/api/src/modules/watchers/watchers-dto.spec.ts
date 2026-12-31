import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateWatcherDto } from './dto/create-watcher.dto';
import { UpdateWatcherDto } from './dto/update-watcher.dto';
import { WatchersQueryDto } from './dto/watchers-query.dto';

function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}

describe('Watchers DTO validation', () => {
  const pipe = createValidationPipe();

  describe('WatchersQueryDto', () => {
    it('accepts valid platform and explicit boolean strings for isActive', async () => {
      const activeOlx = (await pipe.transform(
        { platform: 'OLX', isActive: 'true' },
        { type: 'query', metatype: WatchersQueryDto },
      )) as WatchersQueryDto;
      expect(activeOlx).toEqual({ platform: 'OLX', isActive: true });

      const inactiveVinted = (await pipe.transform(
        { platform: 'VINTED', isActive: 'false' },
        { type: 'query', metatype: WatchersQueryDto },
      )) as WatchersQueryDto;
      expect(inactiveVinted).toEqual({ platform: 'VINTED', isActive: false });
    });

    it('rejects unsupported platforms, invalid isActive values, and unknown query params', async () => {
      for (const value of ['maybe', '1', '0', '']) {
        await expect(
          pipe.transform(
            { isActive: value },
            { type: 'query', metatype: WatchersQueryDto },
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      await expect(
        pipe.transform(
          { platform: 'ALLEGRO' },
          { type: 'query', metatype: WatchersQueryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        pipe.transform(
          { unknown: '1' },
          { type: 'query', metatype: WatchersQueryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('CreateWatcherDto', () => {
    it('trims text fields and normalizes blank aiRequirements to null', async () => {
      const result = (await pipe.transform(
        {
          name: '  iPhone 13  ',
          platform: 'OLX',
          query: '  iphone 13 128gb  ',
          aiRequirements: '   ',
        },
        { type: 'body', metatype: CreateWatcherDto },
      )) as CreateWatcherDto;

      expect(result.name).toBe('iPhone 13');
      expect(result.query).toBe('iphone 13 128gb');
      expect(result.aiRequirements).toBeNull();
    });

    it('rejects userId, unknown fields, negative/float/string prices, and whitespace-only name/query', async () => {
      await expect(
        pipe.transform(
          {
            name: 'iPhone',
            platform: 'OLX',
            query: 'iphone',
            userId: '11111111-1111-4111-8111-111111111111',
          },
          { type: 'body', metatype: CreateWatcherDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        pipe.transform(
          { name: '   ', platform: 'OLX', query: 'iphone' },
          { type: 'body', metatype: CreateWatcherDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        pipe.transform(
          { name: 'iPhone', platform: 'OLX', query: '   ' },
          { type: 'body', metatype: CreateWatcherDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      for (const badPrice of [-10, 120.5, '100']) {
        await expect(
          pipe.transform(
            {
              name: 'iPhone',
              platform: 'OLX',
              query: 'iphone',
              minPrice: badPrice,
            },
            { type: 'body', metatype: CreateWatcherDto },
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      await expect(
        pipe.transform(
          {
            name: 'iPhone',
            platform: 'OLX',
            query: 'iphone',
            aiMatchThreshold: null,
          },
          { type: 'body', metatype: CreateWatcherDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('UpdateWatcherDto', () => {
    it('accepts empty object and explicit null for nullable fields', async () => {
      const empty = (await pipe.transform(
        {},
        { type: 'body', metatype: UpdateWatcherDto },
      )) as UpdateWatcherDto;
      expect(empty).toEqual({});

      const clearFields = (await pipe.transform(
        {
          query: null,
          searchUrl: '  https://www.olx.pl/oferty/q-iphone/  ',
          minPrice: null,
          maxPrice: null,
          aiRequirements: '   ',
        },
        { type: 'body', metatype: UpdateWatcherDto },
      )) as UpdateWatcherDto;
      expect(clearFields).toMatchObject({
        query: null,
        searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
        minPrice: null,
        maxPrice: null,
        aiRequirements: null,
      });
    });

    it('rejects explicit null for non-nullable fields and rejects userId', async () => {
      for (const field of [
        'name',
        'platform',
        'aiMatchThreshold',
        'aiReviewThreshold',
        'aiAnalyzeImages',
        'isActive',
      ]) {
        await expect(
          pipe.transform(
            { [field]: null },
            { type: 'body', metatype: UpdateWatcherDto },
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      await expect(
        pipe.transform(
          { userId: '11111111-1111-4111-8111-111111111111' },
          { type: 'body', metatype: UpdateWatcherDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

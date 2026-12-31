import { HttpStatus, ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import type { AuthUser, Watcher } from '@alert-cenowy/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateWatcherDto } from './dto/create-watcher.dto';
import { UpdateWatcherDto } from './dto/update-watcher.dto';
import { WatcherResponseDto } from './dto/watcher-response.dto';
import { assertValidWatcherState } from './validators/watcher-state.validator';
import { WatchersController } from './watchers.controller';
import type { WatchersService } from './watchers.service';

const API_PARAMETERS_METADATA = 'swagger/apiParameters';
const API_MODEL_PROPERTIES_METADATA = 'swagger/apiModelProperties';

interface ApiBodyExampleMetadata {
  in: string;
  examples?: Record<
    string,
    { summary?: string; value: Record<string, unknown> }
  >;
}

interface ApiModelPropertyMetadata {
  example?: unknown;
}

const AUTH_USER: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'user@example.com',
  createdAt: '2026-12-30T10:00:00.000Z',
};

const WATCHER_ID = '22222222-2222-4222-8222-222222222222';

const SAMPLE_WATCHER: Watcher = {
  id: WATCHER_ID,
  name: 'iPhone 13',
  platform: 'OLX',
  query: 'iphone 13',
  searchUrl: null,
  minPrice: 1200,
  maxPrice: 2200,
  aiRequirements: null,
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-12-30T12:00:00.000Z',
  updatedAt: '2026-12-30T12:00:00.000Z',
};

describe('WatchersController', () => {
  let serviceMock: jest.Mocked<WatchersService>;
  let controller: WatchersController;

  beforeEach(() => {
    serviceMock = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    } as unknown as jest.Mocked<WatchersService>;
    controller = new WatchersController(serviceMock);
  });

  it('protects all endpoints with JwtAuthGuard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      WatchersController,
    ) as unknown[];
    expect(guards).toContain(JwtAuthGuard);
  });

  it('sets HTTP 204 No Content on DELETE handler', () => {
    const status = Reflect.getMetadata(
      HTTP_CODE_METADATA,
      WatchersController.prototype.remove,
    ) as number;
    expect(status).toBe(HttpStatus.NO_CONTENT);
  });

  it('delegates all CRUD actions with the authenticated user ID', async () => {
    serviceMock.create.mockResolvedValue(SAMPLE_WATCHER);
    serviceMock.findAll.mockResolvedValue([SAMPLE_WATCHER]);
    serviceMock.findOne.mockResolvedValue(SAMPLE_WATCHER);
    serviceMock.update.mockResolvedValue({
      ...SAMPLE_WATCHER,
      isActive: false,
    });
    serviceMock.remove.mockResolvedValue(undefined);

    const createDto = {
      name: 'iPhone 13',
      platform: 'OLX' as const,
      query: 'iphone 13',
    };
    const filters = { platform: 'OLX' as const, isActive: true };
    const updateDto = { isActive: false };

    await expect(controller.create(AUTH_USER, createDto)).resolves.toEqual(
      SAMPLE_WATCHER,
    );
    expect(serviceMock.create).toHaveBeenCalledWith(AUTH_USER.id, createDto);

    await expect(controller.findAll(AUTH_USER, filters)).resolves.toEqual([
      SAMPLE_WATCHER,
    ]);
    expect(serviceMock.findAll).toHaveBeenCalledWith(AUTH_USER.id, filters);

    await expect(controller.findOne(AUTH_USER, WATCHER_ID)).resolves.toEqual(
      SAMPLE_WATCHER,
    );
    expect(serviceMock.findOne).toHaveBeenCalledWith(AUTH_USER.id, WATCHER_ID);

    await expect(
      controller.update(AUTH_USER, WATCHER_ID, updateDto),
    ).resolves.toMatchObject({ isActive: false });
    expect(serviceMock.update).toHaveBeenCalledWith(
      AUTH_USER.id,
      WATCHER_ID,
      updateDto,
    );

    await expect(
      controller.remove(AUTH_USER, WATCHER_ID),
    ).resolves.toBeUndefined();
    expect(serviceMock.remove).toHaveBeenCalledWith(AUTH_USER.id, WATCHER_ID);
  });

  it('defines valid mutually exclusive Swagger @ApiBody examples for create and update', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    const createParams = Reflect.getMetadata(
      API_PARAMETERS_METADATA,
      WatchersController.prototype.create,
    ) as ApiBodyExampleMetadata[];
    const createBody = createParams.find((param) => param.in === 'body');

    expect(createBody?.examples).toBeDefined();
    expect(Object.keys(createBody!.examples!)).toEqual(
      expect.arrayContaining(['keywordMode', 'searchUrlMode']),
    );

    for (const example of Object.values(createBody!.examples!)) {
      const dto = (await pipe.transform(example.value, {
        type: 'body',
        metatype: CreateWatcherDto,
      })) as CreateWatcherDto;
      expect(() =>
        assertValidWatcherState({
          platform: dto.platform,
          query: dto.query ?? null,
          searchUrl: dto.searchUrl ?? null,
          minPrice: dto.minPrice ?? null,
          maxPrice: dto.maxPrice ?? null,
          aiMatchThreshold: dto.aiMatchThreshold ?? 75,
          aiReviewThreshold: dto.aiReviewThreshold ?? 45,
        }),
      ).not.toThrow();
    }

    const updateParams = Reflect.getMetadata(
      API_PARAMETERS_METADATA,
      WatchersController.prototype.update,
    ) as ApiBodyExampleMetadata[];
    const updateBody = updateParams.find((param) => param.in === 'body');

    expect(updateBody?.examples).toBeDefined();
    expect(Object.keys(updateBody!.examples!)).toEqual(
      expect.arrayContaining(['toggleActive', 'switchToSearchUrlMode']),
    );

    for (const example of Object.values(updateBody!.examples!)) {
      await expect(
        pipe.transform(example.value, {
          type: 'body',
          metatype: UpdateWatcherDto,
        }),
      ).resolves.toBeDefined();
    }
  });

  it('keeps CreateWatcherDto and WatcherResponseDto default schema examples in keyword mode', () => {
    const createSearchUrlMeta = Reflect.getMetadata(
      API_MODEL_PROPERTIES_METADATA,
      CreateWatcherDto.prototype,
      'searchUrl',
    ) as ApiModelPropertyMetadata;
    const responseSearchUrlMeta = Reflect.getMetadata(
      API_MODEL_PROPERTIES_METADATA,
      WatcherResponseDto.prototype,
      'searchUrl',
    ) as ApiModelPropertyMetadata;

    expect(createSearchUrlMeta.example).toBeNull();
    expect(responseSearchUrlMeta.example).toBeNull();
  });
});

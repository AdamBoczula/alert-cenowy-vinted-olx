import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  type Watcher as WatcherEntity,
} from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { WatchersService } from './watchers.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const WATCHER_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-30T12:00:00.000Z');

function buildWatcherEntity(
  overrides: Partial<WatcherEntity> = {},
): WatcherEntity {
  return {
    id: WATCHER_ID,
    userId: USER_ID,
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
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function createPrismaMock() {
  return {
    watcher: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
}

describe('WatchersService', () => {
  let prismaMock: ReturnType<typeof createPrismaMock>;
  let service: WatchersService;

  beforeEach(() => {
    prismaMock = createPrismaMock();
    service = new WatchersService(prismaMock as unknown as PrismaService);
  });

  describe('create', () => {
    it('applies default AI and status values in keyword mode', async () => {
      const entity = buildWatcherEntity();
      prismaMock.watcher.create.mockResolvedValue(entity);

      const result = await service.create(USER_ID, {
        name: 'iPhone 13',
        platform: 'OLX',
        query: 'iphone 13',
        minPrice: 1200,
        maxPrice: 2200,
      });

      expect(prismaMock.watcher.create).toHaveBeenCalledWith({
        data: {
          userId: USER_ID,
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
        },
      });
      expect(result.createdAt).toBe(NOW.toISOString());
      expect('userId' in result).toBe(false);
    });

    it('creates a watcher in searchUrl mode with custom AI settings', async () => {
      const entity = buildWatcherEntity({
        name: 'Winter jacket',
        platform: 'VINTED',
        query: null,
        searchUrl: 'https://www.vinted.pl/catalog?search_text=kurtka',
        minPrice: null,
        maxPrice: null,
        aiRequirements: 'Size M',
        aiMatchThreshold: 80,
        aiReviewThreshold: 50,
        aiAnalyzeImages: true,
      });
      prismaMock.watcher.create.mockResolvedValue(entity);

      const result = await service.create(USER_ID, {
        name: 'Winter jacket',
        platform: 'VINTED',
        searchUrl: 'https://www.vinted.pl/catalog?search_text=kurtka',
        aiRequirements: 'Size M',
        aiMatchThreshold: 80,
        aiReviewThreshold: 50,
        aiAnalyzeImages: true,
      });

      expect(result.searchUrl).toBe(
        'https://www.vinted.pl/catalog?search_text=kurtka',
      );
      expect(result.aiMatchThreshold).toBe(80);
      expect(result.aiReviewThreshold).toBe(50);
      expect(result.aiAnalyzeImages).toBe(true);
    });

    it('rejects aiMatchThreshold below default aiReviewThreshold (45)', async () => {
      await expect(
        service.create(USER_ID, {
          name: 'iPhone 13',
          platform: 'OLX',
          query: 'iphone 13',
          aiMatchThreshold: 40,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMock.watcher.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('filters by userId and sorts deterministically without extra filters', async () => {
      prismaMock.watcher.findMany.mockResolvedValue([buildWatcherEntity()]);

      const result = await service.findAll(USER_ID, {});

      expect(prismaMock.watcher.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      expect(result).toHaveLength(1);
    });

    it('applies optional platform and isActive filters', async () => {
      prismaMock.watcher.findMany.mockResolvedValue([]);

      await service.findAll(USER_ID, { platform: 'VINTED', isActive: false });

      expect(prismaMock.watcher.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, platform: 'VINTED', isActive: false },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
    });
  });

  describe('findOne', () => {
    it('returns mapped watcher when found for user', async () => {
      prismaMock.watcher.findFirst.mockResolvedValue(buildWatcherEntity());

      const result = await service.findOne(USER_ID, WATCHER_ID);

      expect(prismaMock.watcher.findFirst).toHaveBeenCalledWith({
        where: { id: WATCHER_ID, userId: USER_ID },
      });
      expect(result.id).toBe(WATCHER_ID);
    });

    it('throws NotFoundException when watcher does not exist or belongs to another user', async () => {
      prismaMock.watcher.findFirst.mockResolvedValue(null);

      await expect(service.findOne(USER_ID, WATCHER_ID)).rejects.toThrow(
        new NotFoundException('Watcher not found'),
      );
    });
  });

  describe('update', () => {
    it('merges patch fields and switches from query mode to searchUrl mode', async () => {
      const existing = buildWatcherEntity();
      const updated = buildWatcherEntity({
        query: null,
        minPrice: null,
        maxPrice: null,
        searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
      });
      prismaMock.watcher.findFirst.mockResolvedValue(existing);
      prismaMock.watcher.update.mockResolvedValue(updated);

      const result = await service.update(USER_ID, WATCHER_ID, {
        query: null,
        minPrice: null,
        maxPrice: null,
        searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
      });

      expect(prismaMock.watcher.update).toHaveBeenCalledWith({
        where: { id: WATCHER_ID, userId: USER_ID },
        data: {
          query: null,
          minPrice: null,
          maxPrice: null,
          searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
        },
      });
      expect(result.searchUrl).toBe('https://www.olx.pl/oferty/q-iphone/');
      expect(result.query).toBeNull();
    });

    it('accepts empty patch payload without mutating fields', async () => {
      const existing = buildWatcherEntity();
      prismaMock.watcher.findFirst.mockResolvedValue(existing);
      prismaMock.watcher.update.mockResolvedValue(existing);

      const result = await service.update(USER_ID, WATCHER_ID, {});

      expect(prismaMock.watcher.update).toHaveBeenCalledWith({
        where: { id: WATCHER_ID, userId: USER_ID },
        data: {},
      });
      expect(result.id).toBe(WATCHER_ID);
    });

    it('rejects inconsistent merged state before calling update', async () => {
      prismaMock.watcher.findFirst.mockResolvedValue(buildWatcherEntity());

      await expect(
        service.update(USER_ID, WATCHER_ID, { aiReviewThreshold: 80 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prismaMock.watcher.update).not.toHaveBeenCalled();
    });

    it('maps Prisma P2025 race condition to NotFoundException', async () => {
      prismaMock.watcher.findFirst.mockResolvedValue(buildWatcherEntity());
      prismaMock.watcher.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: '7.10.1',
        }),
      );

      await expect(
        service.update(USER_ID, WATCHER_ID, { isActive: false }),
      ).rejects.toThrow(new NotFoundException('Watcher not found'));
    });

    it('throws NotFoundException when existing watcher is not found', async () => {
      prismaMock.watcher.findFirst.mockResolvedValue(null);

      await expect(
        service.update(USER_ID, WATCHER_ID, { isActive: false }),
      ).rejects.toThrow(new NotFoundException('Watcher not found'));
      expect(prismaMock.watcher.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes atomically scoped by id and userId', async () => {
      prismaMock.watcher.deleteMany.mockResolvedValue({ count: 1 });

      await expect(
        service.remove(USER_ID, WATCHER_ID),
      ).resolves.toBeUndefined();
      expect(prismaMock.watcher.deleteMany).toHaveBeenCalledWith({
        where: { id: WATCHER_ID, userId: USER_ID },
      });
    });

    it('throws NotFoundException when deleteMany removes 0 rows', async () => {
      prismaMock.watcher.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove(USER_ID, WATCHER_ID)).rejects.toThrow(
        new NotFoundException('Watcher not found'),
      );
    });
  });
});

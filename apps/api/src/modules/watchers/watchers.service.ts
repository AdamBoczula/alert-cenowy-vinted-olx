import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Watcher,
  WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  WATCHER_DEFAULT_IS_ACTIVE,
} from '@alert-cenowy/shared';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateWatcherDto } from './dto/create-watcher.dto';
import type { UpdateWatcherDto } from './dto/update-watcher.dto';
import type { WatchersQueryDto } from './dto/watchers-query.dto';
import { toWatcherResponse } from './mappers/watcher.mapper';
import { assertValidWatcherState } from './validators/watcher-state.validator';

const WATCHER_NOT_FOUND_MESSAGE = 'Watcher not found';

@Injectable()
export class WatchersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateWatcherDto): Promise<Watcher> {
    const query = dto.query ?? null;
    const searchUrl = dto.searchUrl ?? null;
    const minPrice = dto.minPrice ?? null;
    const maxPrice = dto.maxPrice ?? null;
    const aiRequirements = dto.aiRequirements ?? null;
    const aiMatchThreshold =
      dto.aiMatchThreshold ?? WATCHER_DEFAULT_AI_MATCH_THRESHOLD;
    const aiReviewThreshold =
      dto.aiReviewThreshold ?? WATCHER_DEFAULT_AI_REVIEW_THRESHOLD;
    const aiAnalyzeImages =
      dto.aiAnalyzeImages ?? WATCHER_DEFAULT_AI_ANALYZE_IMAGES;
    const isActive = dto.isActive ?? WATCHER_DEFAULT_IS_ACTIVE;

    assertValidWatcherState({
      platform: dto.platform,
      query,
      searchUrl,
      minPrice,
      maxPrice,
      aiMatchThreshold,
      aiReviewThreshold,
    });

    const created = await this.prisma.watcher.create({
      data: {
        userId,
        name: dto.name,
        platform: dto.platform,
        query,
        searchUrl,
        minPrice,
        maxPrice,
        aiRequirements,
        aiMatchThreshold,
        aiReviewThreshold,
        aiAnalyzeImages,
        isActive,
      },
    });

    return toWatcherResponse(created);
  }

  async findAll(userId: string, filters: WatchersQueryDto): Promise<Watcher[]> {
    const watchers = await this.prisma.watcher.findMany({
      where: {
        userId,
        ...(filters.platform !== undefined
          ? { platform: filters.platform }
          : {}),
        ...(filters.isActive !== undefined
          ? { isActive: filters.isActive }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return watchers.map(toWatcherResponse);
  }

  async findOne(userId: string, id: string): Promise<Watcher> {
    const watcher = await this.prisma.watcher.findFirst({
      where: { id, userId },
    });

    if (!watcher) {
      throw new NotFoundException(WATCHER_NOT_FOUND_MESSAGE);
    }

    return toWatcherResponse(watcher);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateWatcherDto,
  ): Promise<Watcher> {
    const existing = await this.prisma.watcher.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new NotFoundException(WATCHER_NOT_FOUND_MESSAGE);
    }

    const nextPlatform =
      dto.platform !== undefined ? dto.platform : existing.platform;
    const nextQuery = dto.query !== undefined ? dto.query : existing.query;
    const nextSearchUrl =
      dto.searchUrl !== undefined ? dto.searchUrl : existing.searchUrl;
    const nextMinPrice =
      dto.minPrice !== undefined ? dto.minPrice : existing.minPrice;
    const nextMaxPrice =
      dto.maxPrice !== undefined ? dto.maxPrice : existing.maxPrice;
    const nextAiMatchThreshold =
      dto.aiMatchThreshold !== undefined
        ? dto.aiMatchThreshold
        : existing.aiMatchThreshold;
    const nextAiReviewThreshold =
      dto.aiReviewThreshold !== undefined
        ? dto.aiReviewThreshold
        : existing.aiReviewThreshold;

    assertValidWatcherState({
      platform: nextPlatform,
      query: nextQuery,
      searchUrl: nextSearchUrl,
      minPrice: nextMinPrice,
      maxPrice: nextMaxPrice,
      aiMatchThreshold: nextAiMatchThreshold,
      aiReviewThreshold: nextAiReviewThreshold,
    });

    const data: Prisma.WatcherUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.platform !== undefined ? { platform: dto.platform } : {}),
      ...(dto.query !== undefined ? { query: dto.query } : {}),
      ...(dto.searchUrl !== undefined ? { searchUrl: dto.searchUrl } : {}),
      ...(dto.minPrice !== undefined ? { minPrice: dto.minPrice } : {}),
      ...(dto.maxPrice !== undefined ? { maxPrice: dto.maxPrice } : {}),
      ...(dto.aiRequirements !== undefined
        ? { aiRequirements: dto.aiRequirements }
        : {}),
      ...(dto.aiMatchThreshold !== undefined
        ? { aiMatchThreshold: dto.aiMatchThreshold }
        : {}),
      ...(dto.aiReviewThreshold !== undefined
        ? { aiReviewThreshold: dto.aiReviewThreshold }
        : {}),
      ...(dto.aiAnalyzeImages !== undefined
        ? { aiAnalyzeImages: dto.aiAnalyzeImages }
        : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    };

    try {
      const updated = await this.prisma.watcher.update({
        where: { id, userId },
        data,
      });
      return toWatcherResponse(updated);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException(WATCHER_NOT_FOUND_MESSAGE);
      }
      throw error;
    }
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.watcher.deleteMany({
      where: { id, userId },
    });

    if (count === 0) {
      throw new NotFoundException(WATCHER_NOT_FOUND_MESSAGE);
    }
  }
}

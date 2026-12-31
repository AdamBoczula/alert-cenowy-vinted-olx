import type { Watcher as WatcherContract } from '@alert-cenowy/shared';
import type { Watcher as WatcherEntity } from '../../../generated/prisma/client';

export function toWatcherResponse(watcher: WatcherEntity): WatcherContract {
  return {
    id: watcher.id,
    name: watcher.name,
    platform: watcher.platform,
    query: watcher.query,
    searchUrl: watcher.searchUrl,
    minPrice: watcher.minPrice,
    maxPrice: watcher.maxPrice,
    aiRequirements: watcher.aiRequirements,
    aiMatchThreshold: watcher.aiMatchThreshold,
    aiReviewThreshold: watcher.aiReviewThreshold,
    aiAnalyzeImages: watcher.aiAnalyzeImages,
    isActive: watcher.isActive,
    createdAt: watcher.createdAt.toISOString(),
    updatedAt: watcher.updatedAt.toISOString(),
  };
}

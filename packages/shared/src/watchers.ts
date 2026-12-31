import type { Platform } from './index.js';

export const WATCHER_NAME_MIN_LENGTH = 1;
export const WATCHER_NAME_MAX_LENGTH = 120;

export const WATCHER_QUERY_MIN_LENGTH = 2;
export const WATCHER_QUERY_MAX_LENGTH = 200;

export const WATCHER_SEARCH_URL_MAX_LENGTH = 2048;

export const WATCHER_PRICE_MIN = 0;
export const WATCHER_PRICE_MAX = 10_000_000;

export const WATCHER_AI_REQUIREMENTS_MAX_LENGTH = 2000;
export const WATCHER_AI_THRESHOLD_MIN = 0;
export const WATCHER_AI_THRESHOLD_MAX = 100;

export const WATCHER_DEFAULT_AI_MATCH_THRESHOLD = 75;
export const WATCHER_DEFAULT_AI_REVIEW_THRESHOLD = 45;
export const WATCHER_DEFAULT_AI_ANALYZE_IMAGES = false;
export const WATCHER_DEFAULT_IS_ACTIVE = true;

export const WATCHER_ALLOWED_SEARCH_HOSTS: Record<Platform, readonly string[]> =
  {
    OLX: ['olx.pl', 'www.olx.pl'],
    VINTED: ['vinted.pl', 'www.vinted.pl'],
  };

export const WATCHER_SEARCH_URL_EXAMPLES: Record<Platform, string> = {
  OLX: 'https://www.olx.pl/oferty/q-iphone-13/',
  VINTED: 'https://www.vinted.pl/catalog?search_text=kurtka',
};

export type WatcherSearchMode = 'query' | 'searchUrl';

export interface Watcher {
  id: string;
  name: string;
  platform: Platform;
  query: string | null;
  searchUrl: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  aiRequirements: string | null;
  aiMatchThreshold: number;
  aiReviewThreshold: number;
  aiAnalyzeImages: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWatcherRequest {
  name: string;
  platform: Platform;
  query?: string | null;
  searchUrl?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  aiRequirements?: string | null;
  aiMatchThreshold?: number;
  aiReviewThreshold?: number;
  aiAnalyzeImages?: boolean;
  isActive?: boolean;
}

export interface UpdateWatcherRequest {
  name?: string;
  platform?: Platform;
  query?: string | null;
  searchUrl?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  aiRequirements?: string | null;
  aiMatchThreshold?: number;
  aiReviewThreshold?: number;
  aiAnalyzeImages?: boolean;
  isActive?: boolean;
}

export interface WatchersFilterParams {
  platform?: Platform;
  isActive?: boolean;
}

function hasInvalidUrlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || /\s/.test(value[i])) {
      return true;
    }
  }
  return false;
}

export function isValidWatcherSearchUrl(
  rawUrl: string,
  platform: Platform,
): boolean {
  if (typeof rawUrl !== 'string') {
    return false;
  }

  if (
    !Object.prototype.hasOwnProperty.call(
      WATCHER_ALLOWED_SEARCH_HOSTS,
      platform,
    )
  ) {
    return false;
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > WATCHER_SEARCH_URL_MAX_LENGTH) {
    return false;
  }

  if (hasInvalidUrlCharacter(trimmed)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') {
    return false;
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return false;
  }

  if (parsed.port !== '') {
    return false;
  }

  const allowedHosts = WATCHER_ALLOWED_SEARCH_HOSTS[platform];
  return allowedHosts.includes(parsed.hostname.toLowerCase());
}

export function getWatcherSearchMode(
  watcher: Pick<Watcher, 'query' | 'searchUrl'>,
): WatcherSearchMode {
  return watcher.searchUrl !== null ? 'searchUrl' : 'query';
}

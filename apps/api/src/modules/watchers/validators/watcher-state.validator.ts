import { BadRequestException } from '@nestjs/common';
import { isValidWatcherSearchUrl, type Platform } from '@alert-cenowy/shared';

export interface WatcherCandidateState {
  platform: Platform;
  query: string | null;
  searchUrl: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  aiMatchThreshold: number;
  aiReviewThreshold: number;
}

export function assertValidWatcherState(state: WatcherCandidateState): void {
  const errors: string[] = [];

  if (state.query === null && state.searchUrl === null) {
    errors.push('Either query or searchUrl must be provided');
  } else if (state.query !== null && state.searchUrl !== null) {
    errors.push('Provide either query or searchUrl, not both');
  } else if (state.query !== null) {
    if (
      state.minPrice !== null &&
      state.maxPrice !== null &&
      state.minPrice > state.maxPrice
    ) {
      errors.push('minPrice must be less than or equal to maxPrice');
    }
  } else if (state.searchUrl !== null) {
    if (state.minPrice !== null || state.maxPrice !== null) {
      errors.push(
        'minPrice and maxPrice are not allowed when searchUrl is provided',
      );
    }

    if (!isValidWatcherSearchUrl(state.searchUrl, state.platform)) {
      errors.push(
        'searchUrl must be a valid https URL on an allowed host for the selected platform',
      );
    }
  }

  if (state.aiReviewThreshold > state.aiMatchThreshold) {
    errors.push(
      'aiReviewThreshold must be less than or equal to aiMatchThreshold',
    );
  }

  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
}
